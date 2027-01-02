## Why

A save can hold settings of programs that have no counterpart on the new computer, such as a program for Windows alone, or of a program that could not be installed there. The result of a setup does not name all of these programs. A person can then delete the save, or the old computer, without knowing that it was their only copy.

Two ways to the files exist today. A person can rename a save without a password to `.zip` and unpack it. That does not say which settings did not come, where each file was or why it stayed, and a save with a password cannot be unpacked that way. On the old computer, the command `export-config` copies the files that a setup names into an ordinary folder. It needs that computer and a terminal, copies each login as it is, and does not say what the new computer can use.

## What Changes

- “What stays in the save” names every program whose settings do not come to this computer, before the setup and after it, each once and with the reason. A program that could not be installed counts, and so does one that the person has to get alone and has not. An installed app whose settings could not be written is not in this list: the result names it with the settings that failed.
- The list, its count and the folder have one source: the dry run of `extract-settings`, with the same options as the later write. Until it answers, the line has no number. When Endstate could not check which programs are here, the list says so, and the line does too when the list is empty.
- The line stands on the page itself, never behind “N more things to know”. After a setup it says “Keep this save” for every kind of setting that stays.
- One button writes those settings into an ordinary folder and opens it. The question before it names the logins that Endstate found, and says that the files have no password, that a guide in the folder says where each file was, and that the person should read the files before they give them to another person or an online assistant. After it, the page says where the folder is, and that deleting it takes everything back.
- The question before a save is deleted says that it can be the only copy of settings that are not on this computer. It has no number, because the engine knows what would come and not what is here.
- Settings have the name that the engine gives them, and not one made from a module ID, where the engine names them.

## What the folder does not get

Settings that the person left out, or that the setup still brings, are not in the list and not in the folder, except those of a program that could not be installed. With the settings switched off, the page points to that switch. An app that waits for an answer of the person is in the list until the answer is given, because the engine counts its settings as ones that do not come now.

## Limits

- On the old computer the app does not know the next system. It cannot name these programs there, and the save keeps their settings.
- The question before deleting a save does not know whether it holds settings, so it says “can be”. A plain list of apps does not have the sentence.
- An engine without the command gives no button and no count. The list after a setup names what the engine says of it.

## Capabilities

### Modified Capabilities

This capability comes from a change that is still open, `set-up-apps-on-one-screen`, which is archived before this one.

- `setup-screen`: what stays in the save, the way to its files, and the question before a save is deleted.

## Impact

The app calls `extract-settings --dry-run` beside the page before a setup and beside its result, and only when `capabilities` names it. The page does not wait for it, and neither does “Install”: the engine gives each run its turn at the package managers. The write makes a new folder in the home folder of the person. A small command of the app finds a free name for it.

The engine must bring `leftOut` and `waitsForProgram` in `restorable[]`, and `displayName` in `staying[]`. They come with the first release that has `extract-settings`. Settings that would come without the choice of the person are in `restorable[]` with `leftOut`, and never in the folder. When an answer has them in `programs[]` all the same, with only the reason `excluded_by_profile`, the app does not name them and offers no folder. Settings of a Windows app whose Linux counterpart the person said no to stay whatever the person chooses. They are in the list and in the folder, because the person said no to the counterpart and not to their settings.
