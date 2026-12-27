#!/usr/bin/env bash
# Installs a built Endstate deb or rpm and proves the installed package: the
# bundled engine runs from its installed path, a CLI install keeps the `endstate`
# command, and removal leaves no files behind. A deb is also upgraded from an older
# build, as a person does with the deb that the app offers to download; the upgrade
# must replace its files. An rpm is reinstalled instead: no older rpm exists to
# upgrade from, so no stale-file check runs for it.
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
    remove_package() { "${sudo_cmd[@]}" apt-get purge -y "$name"; }
    is_installed() { dpkg-query -W -f '${db:Status-Status}' "$name" 2> /dev/null | grep -qx installed; }
    installed_version() { dpkg-query -W -f '${Version}' "$name"; }
    package_version() { dpkg-deb -f "$package" Version; }
    # Sets $older to an older build of the same package, so its upgrade is a real one that must replace its files.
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
desktop_entry=/usr/share/applications/Endstate.desktop
[ -f "$desktop_entry" ] || fail "the desktop entry is missing"
grep -qx 'Exec=.* %u' "$desktop_entry" || fail "the desktop entry does not pass a link or a save on: $(grep '^Exec=' "$desktop_entry")"
for type in x-scheme-handler/endstate application/x-endstate; do
  grep '^MimeType=' "$desktop_entry" | tr '=;' '\n\n' | grep -qx "$type" || fail "the desktop entry does not name $type: $(grep '^MimeType=' "$desktop_entry")"
done
[ -f /usr/share/mime/packages/endstate.xml ] || fail "the package does not tell the system what a save is"
# The app runs the sidecar with ENDSTATE_ROOT under /usr/lib/Endstate/engine; this runs it the same way.
node scripts/audit-linux-package.mjs --installed

if [ "$kind" = deb ]; then
  step "upgrade from the older build"
  install_package "$package" || fail "the upgrade failed"
  [ "$(installed_version)" = "$(package_version)" ] || fail "the upgrade left version $(installed_version), not $(package_version)"
  [ ! -e /usr/lib/Endstate/engine/modules/stale-from-older-build.txt ] || fail "the upgrade left a file of the older build behind"
else
  step "reinstall the same build (this is not an upgrade check)"
  reinstall_package
  [ "$(installed_version)" = "$(package_version)" ] || fail "the reinstall left version $(installed_version), not $(package_version)"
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
  echo "PASS installed deb $name: engine ran from its installed path, the CLI install stayed first on PATH, an upgrade left no stale file, and removal left no file behind"
else
  echo "PASS installed rpm $name: engine ran from its installed path, the CLI install stayed first on PATH, a reinstall worked, and removal left no file behind (no rpm upgrade was checked)"
fi
