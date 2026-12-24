# Restore files outside the settings of an app

## Why

From engine 2.38 on, a restore filter leaves out everything in a setup that the engine does not confirm as settings of an app. A setup that an older version saved can hold such files, because Endstate has since stopped saving some of them. Some can contain logins. A setup from someone else can hold anything: files, registry values, deletions or a Home Manager configuration. Without a change, the preview does not show what stays out, and the person cannot choose it.

Engine 2.38 also reports what an undo leaves as it is. The app counted these rows as restored.

## What Changes

- When the person chooses to restore settings, the preview lists all of this with one box, because the filter has one word for it. The box starts without a tick, because the list can hold logins or come from someone else.
- While the box has no tick, the text beside it names each ticked app that the setup names for something in this list. The engine has not confirmed these names.
- A ticked box adds the engine's own word from `features.restoreFilter.manifestEntries` to `--restore-filter`. The app never sends it otherwise. The check after the run gets the same filter.
- When the box had no tick, the engine's general warning (`restore_entries_not_selected` without `moduleId`) appears in words that name the box. A warning with `moduleId` stays as the engine wrote it, because it gives the reason.
- On engine 2.38.1, files that the setup lists under an app that the person left out stay out, also with a tick. The preview says that this can happen. The result names the files that the engine marked as left out.
- An undo lists what it leaves as it is, with the engine's reason and next step, and shows the engine's warnings.
- The app also offers an undo when only an interrupted restore is left to put back.

A setup without settings of a known app has no settings choice, so it shows no list and restores none of this.

## Impact

- Affected specs: `restore-module-approval`, `command-warning-presentation`, `gui-thin-layer`.
- An engine without `features.restoreFilter` gets the same commands as before.
