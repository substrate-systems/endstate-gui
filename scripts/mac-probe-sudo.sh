#!/bin/bash
# How often does Homebrew ask for the password, and what comes after a no and after a wrong one?
export HOMEBREW_NO_ASK=1 HOMEBREW_NO_UPGRADE_QUIT_CASKS=1 HOMEBREW_NO_ENV_HINTS=1 HOMEBREW_NO_AUTO_UPDATE=1
A=$PWD/answers; D=~/probe-ask; mkdir -p -m 700 $D; U=$(id -un)
say() { echo; echo "##### $*"; }
older() { local room=$(brew --caskroom)/$1 v; v=$(ls "$room" | head -1); [ -n "$v" ] || return; mv "$room/$v" "$room/0.1"; mv "$room/.metadata/$v" "$room/.metadata/0.1"; brew list --cask --versions "$1"; }
cat > $D/ask <<'ASK'
#!/bin/bash
D=$(dirname "$0")
echo "ask $(date +%T) parent=$PPID args=[$*] for: $(ps -o command= -p $PPID | cut -c1-160)" >> $D/asks
env | sort > $D/env
case $(cat $D/mode) in right) cat $D/word;; wrong) echo not-this-one;; *) exit 1;; esac
ASK
chmod 700 $D/ask; openssl rand -hex 12 > $D/word; W=$(cat $D/word)
try() { # try MODE COMMAND...
  echo "$1" > $D/mode; : > $D/asks; shift; sudo -k; echo "\$ $*"; local from=$SECONDS
  SUDO_ASKPASS=$D/ask HOMEBREW_PROBE=seen OTHER_PROBE=seen "$@" < /dev/null; echo "-> $? after $((SECONDS-from)) s, asked $(wc -l < $D/asks) times"; cat $D/asks; }
say facts; sudo -V | head -1; sudo sh -c 'cat /etc/sudoers.d/*; grep -v "^#" /etc/sudoers | grep .'
say a password that sudo takes, the one of root here; sudo dscl . -passwd /Users/root "$W"; dscl . -authonly root "$W"; echo "-> $?"
printf "Defaults:$U rootpw\n$U ALL=(ALL) PASSWD: ALL\n" > $D/rule; sudo sh -c "cat $D/rule > /etc/sudoers.d/zz-probe; chmod 440 /etc/sudoers.d/zz-probe"; sudo -k; sudo -n true; echo "sudo without a password -> $?"
for c in blackhole-2ch zoom basictex; do
  say "$c: install with a no"; try no brew install --cask $c; brew list --cask --versions $c
  say "$c: install with a wrong one"; try wrong brew install --cask $c; brew list --cask --versions $c
  say "$c: install with the right one"; try right brew install --cask $c; brew list --cask --versions $c; grep PROBE $D/env
  say "$c: update with a no"; older $c; try no brew upgrade --cask $c; brew list --cask --versions $c; ls -d /Applications/zoom* /Library/Audio/Plug-Ins/HAL/* 2>/dev/null
  say "$c: update with the right one"; try right brew upgrade --cask $c; brew list --cask --versions $c; ls -d /Applications/zoom* 2>/dev/null
  say "$c: uninstall with a no"; try no brew uninstall --cask $c; brew list --cask --versions $c; ls -d /Applications/zoom* 2>/dev/null
  say "$c: uninstall with the right one"; try right brew uninstall --cask $c; brew list --cask --versions $c
done
say the window; (sleep 3; screencapture -x $A/window.png) & time osascript -e 'on run argv' -e 'display dialog "To install " & item 1 of argv & ", enter your Mac password." default answer "" with hidden answer buttons {"Skip this app", "Continue"} default button 2 with title "Endstate" giving up after 6' -e 'end run' "Example App"; echo "-> $?"
