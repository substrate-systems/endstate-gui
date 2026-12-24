# Restore files outside the settings of an app

## Why

From engine 2.38 on, a restore filter leaves out every file of a setup that the engine's catalogue does not confirm as part of an app's settings. A setup that an older version saved can hold such files, because the catalogue has since stopped saving some of them. Without a change, a person ticks an app, and some of its saved files stay behind.

## What Changes

- The preview lists these files, with one box for all of them, because the engine takes all or none. The box starts without a tick.
- The text beside the box names each ticked app that has files in this list.
- A ticked box adds the engine's own word from `features.restoreFilter.manifestEntries` to `--restore-filter`. The app never sends it otherwise.
- The engine's warning about files that were left out appears in words that fit the box.
- An undo lists what it leaves as it is, with the engine's reason and next step, and shows the engine's warnings.

## Impact

- Affected specs: `restore-module-approval`.
- An engine without `features.restoreFilter` gets the same commands as before.
