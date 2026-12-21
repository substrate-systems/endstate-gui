#!/usr/bin/env bash
# Installs a built Endstate deb or rpm and proves the installed package: the
# bundled engine runs from its installed path, a CLI install keeps the `endstate`
# command, and removal leaves no files behind. A deb is also upgraded from an older
# build with the in-app updater's own install command, which must replace its files.
# An rpm is reinstalled instead: no rpm upgrade or stale-file check runs, because
# Fedora refuses the updater's rpm command for an unsigned rpm (see the probe below).
# Runs as root, or through sudo.
#
# usage: scripts/check-installed-linux-package.sh deb|rpm <package file>
set -euo pipefail

kind="${1:?usage: check-installed-linux-package.sh deb|rpm <package file>}"
package="$(realpath "${2:?missing package file}")"
sudo_cmd=()
[ "$(id -u)" -eq 0 ] || sudo_cmd=(sudo)

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export HOME="$work/home"
mkdir -p "$HOME/.local/bin"

step() { echo; echo "== $*"; }
fail() { echo "::error::$*"; exit 1; }

case "$kind" in
  deb)
    name="$(dpkg-deb -f "$package" Package)"
    package_files() { dpkg-deb --fsys-tarfile "$package" | tar -t | sed 's|^\./|/|; s|^\.$|/|'; }
    relations() { dpkg-deb -f "$package" Provides Conflicts Replaces Breaks; }
    available_elsewhere() { "${sudo_cmd[@]}" apt-get update -qq && apt-cache show "$name" > /dev/null 2>&1; }
    install_package() { "${sudo_cmd[@]}" apt-get install -y --no-install-recommends "$1"; }
    # The in-app updater installs a downloaded deb with this command (tauri-plugin-updater).
    updater_install() { "${sudo_cmd[@]}" dpkg -i "$package"; }
    remove_package() { "${sudo_cmd[@]}" apt-get purge -y "$name"; }
    is_installed() { dpkg-query -W -f '${db:Status-Status}' "$name" 2> /dev/null | grep -qx installed; }
    installed_version() { dpkg-query -W -f '${Version}' "$name"; }
    package_version() { dpkg-deb -f "$package" Version; }
    # Sets $older to an older build of the same package, so the updater's install is a real upgrade that must replace its files.
    make_older_package() {
      dpkg-deb -R "$package" "$work/older"
      sed -i 's/^Version: .*/Version: 0.0.1/' "$work/older/DEBIAN/control"
      echo stale > "$work/older/usr/lib/Endstate/engine/modules/stale-from-older-build.txt"
      dpkg-deb --root-owner-group -b "$work/older" "$work/older.deb" > /dev/null
      older="$work/older.deb"
    }
    ;;
  rpm)
    name="$(rpm -qp --qf '%{NAME}' "$package")"
    package_files() { rpm -qpl "$package"; }
    relations() { { rpm -qp --conflicts "$package"; rpm -qp --obsoletes "$package"; rpm -qp --provides "$package"; } | grep -Ev "^(\(none\)|$name\b)" || true; }
    available_elsewhere() { dnf -q list --available "$name" > /dev/null 2>&1; }
    install_package() { "${sudo_cmd[@]}" dnf install -y --setopt=install_weak_deps=False "$1"; }
    # The in-app updater would install a downloaded rpm with this command (tauri-plugin-updater), and the app does not
    # use it: rpm 6, on current Fedora, refuses a package without a signature, and the command has no way to ask for less.
    # The release does not sign its rpm, so an rpm install takes updates from the release page. Only probed below.
    updater_install() { "${sudo_cmd[@]}" rpm -U --replacepkgs "$package"; }
    reinstall_package() { "${sudo_cmd[@]}" dnf reinstall -y "$package"; }
    remove_package() { "${sudo_cmd[@]}" dnf remove -y "$name"; }
    is_installed() { rpm -q "$name" > /dev/null 2>&1; }
    installed_version() { rpm -q --qf '%{VERSION}-%{RELEASE}' "$name"; }
    package_version() { rpm -qp --qf '%{VERSION}-%{RELEASE}' "$package"; }
    # Rebuilding an rpm at another version needs rpmbuild, so no older rpm exists and no stale-file check runs for it.
    make_older_package() { older=""; }
    ;;
  *) fail "unknown package kind: $kind" ;;
esac

step "package $name: no command, relation or distro package that a CLI install could collide with"
package_files > "$work/package-files"
if grep -E '/bin/endstate(\.exe)?$' "$work/package-files"; then
  fail "the package installs an endstate command, which shadows or replaces a CLI install"
fi
if [ -n "$(relations | tr -d '[:space:]')" ]; then
  relations
  fail "the package declares Provides, Conflicts, Replaces, Breaks or Obsoletes relations"
fi
if is_installed || available_elsewhere; then
  fail "a distro package named $name already exists; the package name is not its own"
fi

step "a CLI install, as the engine release ships it, before the package is installed"
printf '#!/bin/sh\necho "endstate cli stand-in"\n' > "$HOME/.local/bin/endstate"
chmod +x "$HOME/.local/bin/endstate"
export PATH="$HOME/.local/bin:$PATH"
cli_path="$(command -v endstate)"
cli_sum="$(sha256sum "$cli_path" | cut -d' ' -f1)"
[ "$cli_path" = "$HOME/.local/bin/endstate" ] || fail "the CLI stand-in does not resolve first: $cli_path"

check_cli_untouched() {
  [ "$(command -v endstate)" = "$cli_path" ] || fail "endstate no longer resolves to the CLI install: $(command -v endstate || echo nothing)"
  [ "$(sha256sum "$cli_path" | cut -d' ' -f1)" = "$cli_sum" ] || fail "the package changed the CLI install"
  [ "$(endstate)" = "endstate cli stand-in" ] || fail "the endstate command no longer runs the CLI install"
  [ ! -e /usr/bin/endstate ] || fail "the package left /usr/bin/endstate behind"
}

step "install, then run the engine from the installed path"
older=""
make_older_package
install_package "${older:-$package}"
is_installed || fail "$name is not installed after the install"
check_cli_untouched
[ -x /usr/bin/endstate-engine ] || fail "the engine sidecar is not at /usr/bin/endstate-engine"
[ -x /usr/bin/endstate-gui ] || fail "the app is not at /usr/bin/endstate-gui"
[ -f /usr/share/applications/Endstate.desktop ] || fail "the desktop entry is missing"
# The app runs the sidecar with ENDSTATE_ROOT under /usr/lib/Endstate/engine; this runs it the same way.
node scripts/audit-linux-package.mjs --installed

if [ "$kind" = deb ]; then
  step "upgrade with the in-app updater's own install command"
  updater_install || fail "the updater's own install command failed"
  [ "$(installed_version)" = "$(package_version)" ] || fail "the upgrade left version $(installed_version), not $(package_version)"
  [ ! -e /usr/lib/Endstate/engine/modules/stale-from-older-build.txt ] || fail "the upgrade left a file of the older build behind"
else
  step "reinstall the same build (this is not an upgrade check)"
  reinstall_package
  [ "$(installed_version)" = "$(package_version)" ] || fail "the reinstall left version $(installed_version), not $(package_version)"

  # Reported, never a pass or a failure: the app offers an rpm install only the release page while this is refused.
  step "probe: the updater's own rpm command (not an upgrade check)"
  if probe_output="$(updater_install 2>&1)"; then
    echo "::notice::the updater's own rpm command succeeded here ($(rpm --version)); an rpm could update in place once an installed rpm has updated itself in the app"
  else
    echo "$probe_output"
    echo "::notice::the updater's own rpm command was refused here ($(rpm --version)), so the app offers an rpm install only the release page"
  fi
fi
check_cli_untouched
node scripts/audit-linux-package.mjs --installed

step "remove: nothing of the package stays"
remove_package
if is_installed; then fail "$name is still installed after removal"; fi
check_cli_untouched
while read -r path; do
  # Directories can be shared with other packages; /usr/lib/Endstate is checked below.
  if { [ -e "$path" ] || [ -L "$path" ]; } && [ ! -d "$path" ]; then
    fail "removal left $path behind"
  fi
done < "$work/package-files"
if [ -e /usr/lib/Endstate ]; then
  # A package manager may leave a directory that it did not claim; a file or link that is left is the failure.
  leftovers="$(find /usr/lib/Endstate ! -type d)"
  [ -z "$leftovers" ] || fail "removal left files behind: $leftovers"
  echo "::warning::removal left empty directories under /usr/lib/Endstate: $(find /usr/lib/Endstate -type d | tr '\n' ' ')"
fi

echo
if [ "$kind" = deb ]; then
  echo "PASS installed deb $name: engine ran from its installed path, the CLI install stayed first on PATH, the updater's install command upgraded it with no stale file, and removal left no file behind"
else
  echo "PASS installed rpm $name: engine ran from its installed path, the CLI install stayed first on PATH, a reinstall worked, and removal left no file behind (no rpm upgrade was checked)"
fi
