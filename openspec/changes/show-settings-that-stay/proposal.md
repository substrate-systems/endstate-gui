## Why

A save can hold settings of programs that have no counterpart on the new computer, such as a program for Windows alone, or of a program that could not be installed there. The result of a setup does not name all of these programs. A person can then delete the save, or the old computer, without knowing that it was their only copy.

Two ways to the files exist today. A person can rename a save without a password to `.zip` and unpack it, and “Show the file” leads to that save. Neither says which settings did not come, where each file was or why it stayed, and a save with a password cannot be unpacked that way.

## What Changes

- “What stays in the save” names every program whose settings do not come to this computer, before the setup and after it, each once and with the reason. A program that could not be installed counts, and so does one that the person has to get alone and has not.
- The list, its count and the folder have one source: the dry run of `extract-settings`, with the same options as the later write. Until it answers, the line has no number. When Endstate could not check which programs are here, the list says so.
- The line stands on the page itself, never behind “N more things to know”. After a setup it says “Keep this save” for every kind of setting that stays.
- One button writes those settings into an ordinary folder and opens it. The question before it names the logins that Endstate found, and says that the files have no password, that a guide in the folder says where each file was, and that the person should read the files before they give them to another person or an online assistant. After it, the page says where the folder is, and that deleting it takes everything back.
- The question before a save is deleted says how many programs have settings in it that did not come to this computer, and that the save can be their only copy.
- Settings have the name that the engine gives them, and not one made from a module ID, where the engine names them.

## What the folder does not get

Settings that the person left out, or that the setup still brings, are not in the list and not in the folder, except those of a program that could not be installed. With the settings switched off, the page points to that switch. An app that waits for an answer of the person is in the list until the answer is given, because the engine counts its settings as ones that do not come now.

## Limits

- On the old computer the app does not know the next system. It cannot name these programs there, and the save keeps their settings.
- For a save with a password, or one that is only online, the question before deleting cannot know whether settings stay in it. It says so.
- An engine without the command gives no button, no count and no new question. The list after a setup names what the engine says of it.

## Capabilities

### Modified Capabilities

This capability comes from a change that is still open, `set-up-apps-on-one-screen`, which is archived before this one.

- `setup-screen`: what stays in the save, the way to its files, and the question before a save is deleted.

## Impact

The app calls `extract-settings --dry-run` when the page before a setup, the result of a setup or the question before deleting a save is shown, and only when `capabilities` names it. It asks the package managers and reads the save, so a setup that starts meanwhile waits for it. The write makes a new folder in the home folder of the person. A small command of the app finds a free name for it.
