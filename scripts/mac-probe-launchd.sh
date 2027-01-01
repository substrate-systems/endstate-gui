#!/bin/bash
# What does launchd say about a job that is there, gone, disabled, or switched off in the system settings?
L=com.example.probe.daily; U=$(id -u); F=~/Library/LaunchAgents/$L.plist; D=~/probe; A=$PWD/answers
mkdir -p ~/Library/LaunchAgents $D
printf '#!/bin/sh\ndate >> "$HOME/probe/ran"\nenv > "$HOME/probe/env"\n' > $D/endstate; chmod +x $D/endstate
cat > $F <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>$L</string><key>ProgramArguments</key><array><string>$D/endstate</string><string>run</string></array>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer></dict><key>RunAtLoad</key><true/></dict></plist>
PLIST
say() { echo; echo "##### $*"; }
run() { echo "\$ $*"; "$@" 2>&1 | head -${LINES_MAX:-12}; echo "-> ${PIPESTATUS[0]}"; }
allowed() { osascript -l JavaScript -e 'function run(a) { ObjC.import("ServiceManagement"); return "status " + $.SMAppService.statusForLegacyURL($.NSURL.fileURLWithPath(a[0])) }' "${1:-$F}" 2>&1; }
state() { time allowed; LINES_MAX=3 run launchctl print gui/$U/$L; launchctl print-disabled gui/$U | grep -n "probe\|disabled services\|login item" | head -5; sudo sfltool dumpbtm 2>/dev/null | grep -B12 -A6 "$L" | head -40; }
say facts; sw_vers; id; launchctl managername; (exec 3</dev/tty) && echo tty || echo "no tty"
say not there; allowed; allowed /nowhere.plist; run launchctl print gui/$U/$L; run launchctl bootout gui/$U/$L; run launchctl print gui/99999
say bootstrap; run launchctl bootstrap gui/$U $F; sleep 3; state; cat $D/ran $D/env
say the system settings
open "x-apple.systempreferences:com.apple.LoginItems-Settings.extension"; sleep 12; screencapture -x "$A/settings-1.png"
cat > $D/ui.applescript <<'UI'
on walk(e, depth, found)
  tell application "System Events"
    try
      repeat with c in (UI elements of e)
        set r to role of c
        set t to ""
        try
          set t to (description of c) & " | " & (name of c as text)
        end try
        try
          set t to t & " | " & (value of c as text)
        end try
        if r is in {"AXCheckBox", "AXSwitch", "AXStaticText", "AXButton"} then set end of found to (depth as text) & " " & r & " " & t
        set found to my walk(c, depth + 1, found)
      end repeat
    end try
  end tell
  return found
end walk
tell application "System Events" to set w to window 1 of process "System Settings"
set AppleScript's text item delimiters to linefeed
return my walk(w, 0, {}) as text
UI
true
cat > $D/press.applescript <<'UI'
on lastSwitch(e, best)
  tell application "System Events"
    try
      repeat with c in (UI elements of e)
        if role of c is "AXCheckBox" and (name of c as text) is "endstate" then set best to c
        set best to my lastSwitch(c, best)
      end repeat
    end try
  end tell
  return best
end lastSwitch
tell application "System Events"
  set s to my lastSwitch(window 1 of process "System Settings", missing value)
  if s is missing value then return "no switch"
  click s
  return "pressed " & (description of s)
end tell
UI
osascript $D/press.applescript; sleep 4; screencapture -x "$A/settings-2.png"; state
say allowed again; osascript $D/press.applescript; sleep 5; state
say off, and Endstate goes off and on; osascript $D/press.applescript; sleep 4; state; cp $F $D/copy; launchctl bootout gui/$U/$L; rm $F; sleep 2; allowed; cp $D/copy $F; allowed; run launchctl bootstrap gui/$U $F; sleep 2; state
say allowed again after that; osascript $D/press.applescript; sleep 5; state
osascript -e 'quit app "System Settings"'
say a service of root, and a no
export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_ENV_HINTS=1 HOMEBREW_NO_INSTALL_CLEANUP=1
brew info --cask stats; brew install --cask stats 2>&1 | tail -3
printf '#!/bin/sh\necho "$PPID $(ps -o command= -p $PPID)" >> "$HOME/probe/asked"\nexit 1\n' > $D/no; chmod +x $D/no
sudo sh -c "echo '$(id -un) ALL=(ALL) PASSWD: ALL' > /etc/sudoers.d/zz-probe; chmod 440 /etc/sudoers.d/zz-probe"; sudo -k; sudo -n true; echo "sudo without a password -> $?"
C=$(brew --caskroom)/stats; V=$(ls $C | grep -v '^\.' | head -1); mv $C/$V $C/0.1; mv $C/.metadata/$V $C/.metadata/0.1
export SUDO_ASKPASS=$D/no
LINES_MAX=60 run brew upgrade --cask stats; cat $D/asked; rm -f $D/asked; brew list --cask --versions stats; ls -d /Applications/Stats.app
LINES_MAX=60 run brew uninstall --cask stats; cat $D/asked; brew list --cask --versions stats; ls -d /Applications/Stats.app
