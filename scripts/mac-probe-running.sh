#!/usr/bin/env bash
# What says that an app of a Mac is open? Three ways, side by side, for apps that start in different ways.
A=answers; mkdir -p $A
export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_ENV_HINTS=1 HOMEBREW_NO_INSTALL_CLEANUP=1
say() { echo; echo "=== $*"; }
limited() { perl -e 'alarm shift; exec @ARGV' "$@"; }

cat > running.js <<'JS'
ObjC.import('AppKit')
function run() {
  const text = v => v.isNil() ? '' : ObjC.unwrap(v.path)
  return ObjC.unwrap($.NSWorkspace.sharedWorkspace.runningApplications)
    .map(a => [a.processIdentifier, a.activationPolicy, text(a.bundleURL), text(a.executableURL)].join('\t')).join('\n')
}
JS

look() { # NAME: what each way says about NAME
  say "$1"
  echo "-- NSWorkspace"; limited 60 osascript -l JavaScript running.js 2>&1 | grep -i "$1"
  echo "-- lsappinfo"; limited 60 lsappinfo list 2>&1 | grep -i -A6 "$1" | grep -i "ASN\|path\|pid\|type" | head -12
  echo "-- lsof txt"; limited 120 lsof -n -P -w -a -u "$(id -u)" -d txt -Fpn 2>/dev/null | awk '/^p/{p=$0} /^n/{print p, $0}' | grep -i "applications/[^/]*$1" | grep -v "\.dylib\|\.framework/Versions/[^/]*/[^/]*$" | head -12
  echo "-- ps comm"; ps -Axo pid=,ppid=,comm= | grep -i "$1" | head -12
  echo "-- ps of all below the app's process"; ps -Axo pid=,ppid=,command= | grep -i "$1" | grep -v grep | cut -c1-220 | head -8
}

say "time of each way with nothing open"
time (limited 60 osascript -l JavaScript running.js > /dev/null)
time (limited 60 lsappinfo list > /dev/null)
time (limited 120 lsof -n -P -w -a -u "$(id -u)" -d txt -Fpn > /dev/null 2>&1)
time (ps -Axo comm= > /dev/null)
say "all running apps"; osascript -l JavaScript running.js

say "a script as the main program"
S="/Applications/Example Script.app"; mkdir -p "$S/Contents/MacOS"
printf '#!/bin/bash\nsleep 400\n' > "$S/Contents/MacOS/example"; chmod +x "$S/Contents/MacOS/example"
cat > "$S/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>org.example.script</string><key>CFBundleName</key><string>Example Script</string><key>CFBundleExecutable</key><string>example</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>
PLIST
open -g "$S"; sleep 5; look "Example Script"

for pair in "zap:ZAP" "freecad:FreeCAD" "grandperspective:GrandPerspective" "rectangle:Rectangle" "visual-studio-code:Visual Studio Code"; do
  cask="${pair%%:*}"; name="${pair#*:}"
  say "install $cask"; limited 900 brew install --cask "$cask" 2>&1 | tail -2
  xattr -dr com.apple.quarantine "/Applications/$name.app"
  limited 60 open -g "/Applications/$name.app"; sleep 25; look "$name"
done

say "started from a terminal by its path"
"/Applications/GrandPerspective.app/Contents/MacOS/GrandPerspective" > /dev/null 2>&1 & sleep 8; look GrandPerspective

say "without a desktop session of its own (setsid, no terminal)"
python3 -c 'import os,sys; os.setsid(); os.execvp(sys.argv[1], sys.argv[1:])' osascript -l JavaScript running.js < /dev/null | wc -l

say "the app after its main window is closed, or ended"
kill "$(pgrep -x GrandPerspective | head -1)"; sleep 3; osascript -l JavaScript running.js | grep -c GrandPerspective
say "parts that run while the app is closed"
ls -d /Applications/*.app/Contents/Library/LoginItems/* /Applications/*.app/Contents/XPCServices/* /Applications/*.app/Contents/PlugIns/* 2>/dev/null | head -20
time (limited 120 lsof -n -P -w -a -u "$(id -u)" -d txt -Fpn > /dev/null 2>&1)
