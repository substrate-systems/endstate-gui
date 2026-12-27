## Context

The scan and the save are one engine command: `capture --out <file>` finds the apps, collects the settings and writes the file. There is no command that only looks.

## Decisions

### The scan writes the file, and Save copies it

The scan writes to the capture cache. When the person leaves nothing out, Save copies this file to the chosen place, so what the person saw is what they get, and Save takes a moment.

When something is left out, Save runs `capture` again with `--exclude`, and the receipt takes its numbers from that second answer. The alternative, to edit the file in the app, would move a rule of the engine into the app: who owns the settings that two apps share is decided there.

The second run can meet another computer than the first, for example without an app that was removed in between. The engine then refuses an id that it no longer finds. The screen says so and offers to look again.

### One function says what is known

A person wipes the computer on the word of this screen. So `tableOf` in `src/lib/save-choices.ts` makes one table of the look and the choices, with every piece of the save: each app, the files of each module and each preference. `compare` puts the answer that wrote the file beside it. `whatIsKnown` in `src/lib/save-known.ts` turns the table into words, and the components only draw.

Before, the tiles, the card, the lines and the receipt each worked out what the file would have. They followed the same rules with small differences, and a difference was a wrong word about a file. With one table, a wrong word can only come from a wrong table, and the answer of the engine is compared with that table before the file goes to its place.

### Settings that two apps share

The file has a group of settings or does not have it. So a group has one choice, and the choice belongs to the group. It is in the save when it is not switched off and one of its apps is saved, or when it stands alone. Every card with the group shows the same switch and names the other apps that it counts for, also when another app brings all that is saved of the group. A card has no switch when there is nothing of the group in the save to switch off.

An earlier version kept the choice for settings under each app. Then a press on one card changed nothing in the file while another app had the settings, and each look had to work out which app still named a choice. That gave wrong reasons and switched settings on. With one choice for each group these rules do not exist.

### What `--exclude` gets

The list comes from the table: each left-out app that the look has, and each module that is not in the save. So a module goes also when only a distribution package without a tile is left for it. A choice that waits for an app is not in the list. When such an app is in the answer that would be saved, nothing is written.

The engine decides which preferences go with a left-out app, because an app that stays can keep them. It says so in `keepsSettingIds`, from the same rule that `--exclude` uses. The screen does not guess it.

### Which app is the same app

`excludeId` is the package that the engine names an app by, and that changes when a list of a package manager fails: an app that Flatpak and apt both have comes back as the one that can still be read. So the engine sends `names`, with every exact name that an app has on this computer. `recognise` in `src/lib/save-choices.ts` finds an app again by its id, else by a name that only one known app had. The words on a tile are never used: they move to another app when their app is removed.

When two apps could be the known one, both are other apps. When the known one was left out, both are left out, and the screen says so with "Save them". An app that the person did not leave out can then be out, but never without a line. The other way puts something in the file that the person left out.

`became` keeps which apps a left-out app was replaced by, until it is here itself. "Save them", or a press on each tile, is a newer choice about the same thing, so `newest` then removes the older one. No later look can find it again. When the person saves only one of two parts, the older choice stays, because the other part is still left out.

### What a look changes for the file

A look changes no choice. Only an app that is here as another one, or as two, has its choice there too. `nextLook` compares two files for each piece: what the file would have had before the look, and what it would have now.

- It was in and is not on this computer: it is in `lost`. The line says "no longer on this computer" only when the look proves it. Files of settings count as gone only when the engine gives the reason `not_found`. A preference never does, because the engine does not say for which app it reads one. An entry of the list of installed programs does not count as gone when two apps of the look have its name, because the engine then does not name the entry.
- It was in, and it is here only with left-out apps: it is in `turned`, and the line names these apps.
- It was out with a left-out app, and an app in the save has it now or it stands alone: it is in `turned` with `isIn`, and the line says that it is in the save now.
- It was left out, and an app that was there before has it as a part now: it is in `turned` with `isInside`. The engine cannot leave out a part of an app, so the line says that the file has it and offers to leave both out. When the file has it and the look did not, nothing is written.
- A left-out thing that is not here at all is in `waiting` or `gone`.

A lost thing stays in `lost` over later looks, and keeps the receipt from a tick, until it is back or the person presses "That's right". That press takes nothing back that a tile names.

`lostIn` finds the losses, of a look and of the file. It asks only which pieces are wanted and absent. A preference that could not be read, of a group without files, is a piece without a name of its own: it is a loss when nothing of the group is there any more, and none when its preferences can be read again. What became of an app explains only why the app itself is absent, so a preference that stayed with nobody is a loss also when the app is there as two.

Two cases have a general reason. When two groups of settings of one app are not here, and only one of them is proven gone, one line speaks of both and says that it is not known if they are still there. When a wanted app is only a part of a left-out app now, the line says that Endstate does not find it, and not that it is a part of the other one.

### How the promise is tested

`src/components/app/save/save-model.generated.test.tsx` walks through random computers, looks, failures, choices and presses on the buttons of the lines. It reads the page as a person does, and compares it with the file of a stand-in engine that shares no code with the screen. `src/test/engine-answers/capture.json` holds answers of the real engine for invented computers, and the stand-in has to give the same ones.

The lines have a judge of their own in `src/test/save-engine/history.ts`. It holds what the person pressed, what each look found and what the invented computer has. From these it works out the two files, and it judges each line as true or false. It takes nothing from the screen but the words on the button that the person presses. Three walks in four are about one group of settings with its apps, because chance alone hardly brings two apps with the same settings, a removal and a second look together. The same judge reads the screen of a fixed list of walks: one app into two, two into one, and one of two gone, at a look and between a look and the save, with files, with preferences alone and with nothing, in and out of the save, with each button pressed before the next change. The usual run takes a part of that list, and `SAVE_SHAPES` takes other parts. A last test fails when a kind of case is not reached.

### What the screen knows about another system

After the scan, the screen asks `plan --target` about the file that the scan wrote. That command reads the file and the catalogue only. A Windows computer asks for Linux and a Linux computer for Windows; a Mac asks for both. The names on the screen come from `target` in the answer. Without an answer, the screen shows nothing about another system, and it never waits for it.

### Names

The shared parts (`src/components/app/board/`) take plain rows with a name, a state and words for a screen reader. They know nothing about saving, so Set up uses them too.

### No "Start scan" page

The person said what they want on the start screen. The press on "Save this computer" starts one look. Going back while it runs leaves it running, because the engine has no command that stops it; coming back shows the same look and not a second one.

### Automatic backup

A scan now starts without a press on "Save", so it can no longer mean that the person wants to keep something. The automatic backup and its one-time question follow the save. A save with something left out does not become the backup of the whole computer.

## Risks

- The second run takes as long as the scan. The screen shows the engine's stages while it runs.
- An engine that sends no icons, makers or versions gives letter tiles, and the card leaves those facts out.
- The discovery on Linux can name a program of the menu that belongs to a package of the distribution, and it does not say so. A note then says that it is not known if that program is in the file.
