#!/bin/bash
# What does Homebrew say when macOS does not let a program change an app?
export HOMEBREW_NO_ASK=1 HOMEBREW_NO_UPGRADE_QUIT_CASKS=1 HOMEBREW_NO_ENV_HINTS=1
A=$PWD/answers; T=grandperspective; N=GrandPerspective; D=~/probe; mkdir -p $D ~/Library/LaunchAgents
say() { echo; echo "##### $*"; }
older() { # make Homebrew believe that an older version is installed
  local room=$(brew --caskroom)/$1 v; v=$(ls "$room" | head -1); [ "$v" = 0.1 ] && return; mv "$room/$v" "$room/0.1"; mv "$room/.metadata/$v" "$room/.metadata/0.1"; brew list --cask --versions "$1"; }
say facts; brew --version; sudo sqlite3 "/Library/Application Support/com.apple.TCC/TCC.db" "select service,client,auth_value from access" | sort | head -60
say install; time brew install --cask $T; ls -ld "/Applications/GrandPerspective.app"; open -a "GrandPerspective"; sleep 6; ps -Axo comm= | grep -i grandp; osascript -e 'quit app "GrandPerspective"'; sleep 2
say an update with all rights; older $T; brew outdated --json=v2 --cask; time brew upgrade --cask $T; echo "-> $?"; brew list --cask --versions $T
say an update without the right to change apps
older $T; for s in SystemPolicyAppBundles SystemPolicyAllFiles; do sudo tccutil reset $s; done
sudo sqlite3 "/Library/Application Support/com.apple.TCC/TCC.db" "select service,client,auth_value from access" | sort | head -60
cat > ~/Library/LaunchAgents/com.example.probe.brew.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>com.example.probe.brew</string><key>ProgramArguments</key><array><string>$(brew --prefix)/bin/brew</string><string>upgrade</string><string>--cask</string><string>$T</string></array>
<key>EnvironmentVariables</key><dict><key>HOMEBREW_NO_AUTO_UPDATE</key><string>1</string><key>HOMEBREW_NO_ASK</key><string>1</string><key>HOMEBREW_NO_UPGRADE_QUIT_CASKS</key><string>1</string></dict>
<key>RunAtLoad</key><true/><key>StandardOutPath</key><string>$D/brew.out</string><key>StandardErrorPath</key><string>$D/brew.err</string></dict></plist>
PLIST
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.example.probe.brew.plist
for i in $(seq 40); do sleep 5; [ $i = 3 ] && screencapture -x $A/app-permission.png; launchctl print gui/$(id -u)/com.example.probe.brew | grep -q "state = running" || break; done
screencapture -x $A/app-permission-2.png
launchctl print gui/$(id -u)/com.example.probe.brew | grep -i "exit\|state"; echo "--- out"; cat $D/brew.out; echo "--- err"; cat $D/brew.err; ls -ld "/Applications/GrandPerspective.app"; brew list --cask --versions $T
ls -la /Applications | grep -i grandp; tail -5 $D/brew.err
launchctl bootout gui/$(id -u)/com.example.probe.brew; rm ~/Library/LaunchAgents/com.example.probe.brew.plist
say the same from this shell; time brew upgrade --cask $T; echo "-> $?"; brew list --cask --versions $T
