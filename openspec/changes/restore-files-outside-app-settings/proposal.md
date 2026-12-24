# Restore files outside the settings of an app

## Why

From engine 2.38 on, a restore filter leaves out everything in a setup that the engine does not confirm as settings of an app. A setup that an older version saved can hold such files, because Endstate has since stopped saving some of them. Some can contain logins. A setup from someone else can hold anything: files, registry values, deletions or a Home Manager configuration. Without a change, the preview does not show what stays out, and the person cannot choose it.

Engine 2.38 also reports what an undo leaves as it is. The app counted these rows as restored.

## What Changes

- When the person chooses to restore settings, the preview lists all of this with one box, because the filter has one word for it. The box starts without a tick, because the list can hold logins or come from someone else.
- While the box has no tick, the text beside it names each ticked app that the setup names for something in this list. The engine has not confirmed these names.
- A ticked box adds the engine's own word from `features.restoreFilter.manifestEntries` to `--restore-filter`. The app never sends it otherwise. The check after the run gets the same filter.
- When the box had no tick, the engine's general warning (`restore_entries_not_selected` without `moduleId`) appears in words that name the box. A warning with `moduleId` stays as the engine wrote it, because it gives the reason.
- The tick is for the whole list, also for files that the setup lists under an app that the person left out. The preview says so. Engine 2.38.1 can leave such files out all the same; the result then names them.
- An undo lists what it leaves as it is, with the engine's reason and next step, and shows the engine's warnings.
- The app also offers an undo when only an interrupted restore is left to put back.

A setup without settings of a known app has no settings choice, so it shows no list and restores none of this.

Known limit: with a tick, the check after the run also looks at places on a network share that the setup itself wants checked, and the preview does not name them, because the engine gives its warning about them only in `plan`.

## Impact

- Affected specs: `restore-module-approval`, `command-warning-presentation`, `gui-thin-layer`.
- Archive order: `restore-results-honest-omissions`, `present-windows-settings` and `clarify-setup-import-and-settings` change the same requirements in two of these specs. The change that is archived later must carry the text of the earlier ones.
- An engine without `features.restoreFilter` gets the same commands as before.
