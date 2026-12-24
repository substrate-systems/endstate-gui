# Restore files outside the settings of an app

## Why

From engine 2.38 on, a restore filter leaves out everything in a setup that the engine does not confirm as settings of an app. A setup that an older version saved can hold such files, because Endstate has since stopped saving some of them. Some can contain logins. A setup from someone else can hold anything: files, registry values, deletions or a Home Manager configuration. Without a change, the preview does not show what stays out, and the person cannot choose it.

Engine 2.38 also reports what an undo leaves as it is. The app counted these rows as restored.

Two older faults are in the way of an honest result. When the person ticks the settings of an app and leaves the app out, the settings can stay out while the result says "Setup complete". And the import refuses a save from Linux with settings of the GNOME or KDE desktop, which the engine accepts.

## What Changes

- When the person chooses to restore settings, the preview lists all of this with one box, because the filter has one word for it. The box starts without a tick, because the list can hold logins or come from someone else.
- While the box has no tick, the text beside it names each ticked app that the setup names for something in this list. The engine has not confirmed these names.
- A ticked box adds the engine's own word from `features.restoreFilter.manifestEntries` to `--restore-filter`. The app never sends it otherwise. The check after the run does not get the word: it would look at every place that the setup names, also on another computer, and for files it finds nothing more.
- When the box had no tick, the engine's general warning (`restore_entries_not_selected` without `moduleId`) appears in words that name the box. A warning with `moduleId` stays as the engine wrote it, because it gives the reason.
- The tick is for the whole list, also for files that the setup lists under an app that the person left out. The preview says so. Engine 2.38.1 can leave such files out all the same; the result then names them and says to set up again with all apps.
- Settings that the person ticked and that stayed out, because their app or another app was left out, are named directly under the verdict, with the reason and what to do. The app compares what it sent with the rows of the answer, so this does not depend on a warning from the engine. When the answer has no list, it says only that they may not have been restored. The preview says before the run that they can stay out.
- The app gives an app left out as the reason only when bringing that app would bring the settings back. So it says nothing about apps for settings that the setup only claims for an app, for a saved set that the engine does not restore any more, and for an app that is in the run. Other texts give the reason there: the one about the box, or the engine's own. When a run ends without a list and no app in the list owns the settings, it says nothing about apps either.
- An undo lists what it leaves as it is, with the engine's reason and next step, and shows the engine's warnings.
- An undo that changes nothing says so. If the engine names the run (`revertedRestoreRunId`), the app offers a button that closes it, because only then can the person undo the setup before it. If everything left is pending, there is no button.
- The app also offers an undo when only an interrupted restore is left to put back.
- The import accepts a save with settings of the Linux desktop, or with a module for several systems, under the same rules as the engine.

A setup without settings of a known app has no settings choice, so it shows no list and restores none of this.

Known limit: the check after the run says nothing about what is outside app settings, also not about a Home Manager configuration.

## Impact

- Affected specs: `restore-module-approval`, `command-warning-presentation`, `gui-thin-layer`, `capture-artifact-flow`.
- Archive order: `restore-results-honest-omissions`, `present-windows-settings` and `clarify-setup-import-and-settings` change the same requirements in two of these specs. The change that is archived later must carry the text of the earlier ones.
- An engine without `features.restoreFilter` gets the same commands as before.
