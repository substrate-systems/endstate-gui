#!/usr/bin/env bash
# Makes a new Fedora computer, installs the built app on it and sets it up from a save (set-up-on-fedora.mjs). The
# computer is a virtual machine that is gone at the end, and nothing of it touches this one.
#
# usage: scripts/move/fedora-vm.sh --rpm FILE --save FILE --out FOLDER [--plan FILE]
#
# With `--plan` it is the rehearsal of the packaged programs. Without it, any save will do: the save, the log and the
# pictures stay on this computer, so a private save can be tried too. Keep `--out` outside of the repository.
#
# A container is no substitute: it has no systemd, no polkit and no PackageKit, so the one-time setup of Nix cannot run
# and the app cannot say what needs the administrator. It also blocks the sandbox of the Flatpaks.
#
# It needs /dev/kvm, qemu-system-x86_64, qemu-img, xorriso, ssh and curl. MEMORY and CPUS change the size of the machine.
set -euo pipefail

usage() { sed -n '5s/^# //p' "$0" >&2; exit 2; }
rpm='' save='' out='' plan=''
while [ $# -gt 0 ]; do
  case "$1" in
    --rpm) rpm="${2:?}" ;;
    --save) save="${2:?}" ;;
    --out) out="${2:?}" ;;
    --plan) plan="${2:?}" ;;
    *) usage ;;
  esac
  shift 2
done
[ -f "$rpm" ] && [ -f "$save" ] && [ -n "$out" ] || usage
[ -z "$plan" ] || [ -f "$plan" ] || usage
[ -w /dev/kvm ] || { echo '::error::There is no /dev/kvm to write to, so this computer cannot run a virtual machine.'; exit 1; }
for tool in qemu-system-x86_64 qemu-img xorriso ssh ssh-keygen scp curl; do
  command -v "$tool" > /dev/null || { echo "::error::$tool is missing"; exit 1; }
done

# Fedora publishes the sum next to the image. Move both together.
image_url=https://download.fedoraproject.org/pub/fedora/linux/releases/45/Cloud/x86_64/images/Fedora-Cloud-Base-Generic-45-1.4.x86_64.qcow2
image_sum=50bdc5e70f6a24f540932d15411c1c6ae9fcfa40fb990d876d83c5cc823b2ad0

here="$(cd "$(dirname "$0")" && pwd)"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/endstate-rehearsal"
image="$cache/$image_sum.qcow2"
work="$(mktemp -d)"
mkdir -p "$cache" "$out"
# shellcheck disable=SC2317,SC2329 # the trap calls it
clean() {
  if [ -f "$work/pid" ]; then kill "$(cat "$work/pid")" 2> /dev/null || true; fi
  rm -rf "$work"
}
trap clean EXIT

echo '==> get Fedora'
if ! echo "$image_sum  $image" | sha256sum --check --status 2> /dev/null; then
  curl -fsSL --retry 3 -o "$work/image" "$image_url"
  echo "$image_sum  $work/image" | sha256sum --check --status || { echo '::error::The image of Fedora has another checksum than the one here.'; exit 1; }
  mv "$work/image" "$image"
fi

echo '==> start the new computer'
ssh-keygen -q -t ed25519 -N '' -f "$work/ssh"
mkdir "$work/seed"
printf 'instance-id: rehearsal\nlocal-hostname: new-computer\n' > "$work/seed/meta-data"
cat > "$work/seed/user-data" << EOF
#cloud-config
users:
  - name: mover
    groups: [wheel]
    shell: /bin/bash
    sudo: "ALL=(ALL) NOPASSWD:ALL"
    ssh_authorized_keys: ["$(cat "$work/ssh.pub")"]
EOF
xorriso -as mkisofs -quiet -volid cidata -joliet -rock -o "$work/seed.iso" "$work/seed"
qemu-img create -q -f qcow2 -F qcow2 -b "$image" "$work/disk.qcow2" 40G
port=22022
qemu-system-x86_64 -enable-kvm -cpu host -smp "${CPUS:-4}" -m "${MEMORY:-8G}" \
  -drive "file=$work/disk.qcow2,if=virtio" -drive "file=$work/seed.iso,if=virtio,format=raw,readonly=on" \
  -nic "user,model=virtio-net-pci,hostfwd=tcp:127.0.0.1:$port-:22" -device virtio-rng-pci \
  -display none -serial "file:$out/console.log" -daemonize -pidfile "$work/pid"

options=(-i "$work/ssh" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR -o ConnectTimeout=5 -o ServerAliveInterval=30)
vm() { ssh "${options[@]}" -p "$port" mover@127.0.0.1 "$@"; }
started=false
for _ in $(seq 60); do
  if vm true < /dev/null 2> /dev/null; then started=true; break; fi
  sleep 5
done
$started || { echo '::error::The virtual machine did not start. Its console:'; tail -n 40 "$out/console.log"; exit 1; }

echo '==> put the app and the save on it'
vm 'mkdir -p rehearsal/scripts' < /dev/null
scp "${options[@]}" -P "$port" -q -r "$here" "$here/../linux-webdriver.mjs" mover@127.0.0.1:rehearsal/scripts/
scp "${options[@]}" -P "$port" -q "$rpm" mover@127.0.0.1:rehearsal/endstate.rpm
scp "${options[@]}" -P "$port" -q "$save" mover@127.0.0.1:rehearsal/move.endstate
[ -z "$plan" ] || scp "${options[@]}" -P "$port" -q "$plan" mover@127.0.0.1:rehearsal/plan.json

# What a Fedora desktop has already, what drives the app, and Git as the program that is here before the move. The
# person has no way to become the administrator but the question of polkit. Nobody can type into that window here, so a
# rule answers yes in its place, for this person alone.
vm bash -s << 'EOF'
set -euo pipefail
cloud-init status --wait > /dev/null || [ $? -eq 2 ]
sudo dnf install -y -q flatpak PackageKit polkit git nodejs webkitgtk6.0 xorg-x11-server-Xvfb
echo '==> load the package lists of PackageKit'
# PackageKit has lists of its own and reads them when it starts. If that fails, it only notes it in the journal, and then
# answers for each package that there is none, without an error. The app then says that no source has Alacritty. On a
# Fedora KDE desktop Discover loads the lists again; nothing does so here. The first answer and the journal show what a
# computer has without this step. It can go when the engine tells "no lists yet" from "no such package".
pkcon --plain resolve alacritty || true
sudo journalctl --no-pager -u packagekit | tail -n 20
sudo pkcon --plain refresh force
pkcon --plain resolve alacritty | grep '^Available' || { echo '::error::PackageKit has no package lists, so this says nothing of the app.'; exit 1; }
echo '==> install the app'
sudo dnf install -y ./rehearsal/endstate.rpm
sudo tee /etc/polkit-1/rules.d/00-rehearsal.rules > /dev/null << 'RULE'
polkit.addRule(function (action, subject) {
  if (action.id == "org.freedesktop.policykit.exec" && subject.user == "mover") return polkit.Result.YES;
});
RULE
sudo touch /etc/endstate-rehearsal
sudo rm -f /etc/sudoers.d/90-cloud-init-users
sudo -k
if sudo -n true 2> /dev/null; then echo '::error::The person can still become the administrator without a question.'; exit 1; fi
EOF

result=0
vm "cd rehearsal && xvfb-run --auto-servernum --server-args='-screen 0 1440x900x24' node scripts/move/set-up-on-fedora.mjs \
  --save \"\$PWD/move.endstate\" --out \"\$PWD/out\" ${plan:+--plan plan.json}" < /dev/null || result=$?
vm 'test ! -d rehearsal/out' < /dev/null || scp "${options[@]}" -P "$port" -q -r mover@127.0.0.1:rehearsal/out/. "$out/"
exit "$result"
