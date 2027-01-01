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
state() { LINES_MAX=40 run launchctl print gui/$U/$L; launchctl print-disabled gui/$U | grep -n "probe\|disabled services\|login item" | head -5; sudo sfltool dumpbtm 2>/dev/null | grep -B12 -A6 "$L" | head -40; }
say facts; sw_vers; id; launchctl managername; (exec 3</dev/tty) && echo tty || echo "no tty"
say not there; run launchctl print gui/$U/$L; run launchctl bootout gui/$U/$L; run launchctl print gui/99999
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
say off, and the file goes and comes back; osascript $D/press.applescript; sleep 4; cp $F $D/copy; rm $F; sleep 2; cp $D/copy $F; run launchctl bootstrap gui/$U $F; state; run launchctl bootout gui/$U/$L
say off, and another program in the file; sed -i '' 's#probe/endstate#probe/endstate2#' $F; cp $D/endstate $D/endstate2; sleep 2; run launchctl bootstrap gui/$U $F; state
osascript -e 'quit app "System Settings"'
say a window in front of another app
open -a TextEdit; sleep 4; osascript -e 'tell application "TextEdit" to activate' ; sleep 2
ask() { osascript -e 'on run argv' ${1:+-e "$1"} -e 'display dialog "To install " & item 1 of argv & ", enter your Mac password." default answer "" with hidden answer buttons {"Skip this app", "Continue"} default button 2 cancel button 1 with title "Endstate" giving up after 8' -e 'end run' "Example App"; }
( ask "" & sleep 4; screencapture -x "$A/front-plain.png"; wait ); echo "-> $?"
osascript -e 'tell application "TextEdit" to activate'; sleep 2
( ask "tell current application to activate" & sleep 4; screencapture -x "$A/front-activate.png"; osascript -e 'tell application "System Events" to keystroke "a b$`\"c"' -e 'tell application "System Events" to key code 36'; wait ); echo "-> $?"
