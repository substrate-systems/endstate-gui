## Why

A save that leaves an app out has a new version, so that an engine that does not know the list of these apps refuses the save and never brings such an app back. The app checks the version of a setup itself and takes only 1 and 2. It would refuse each save of this kind that its own engine made.

In the same saves an app can wait: Endstate cannot tell whether it is a program that the person left out. The app has no words for that.

## What Changes

- Take version 3 together with `form` 1 or 2, and read the rest of the file as that version.
- Say of a higher version that a newer Endstate made the setup, and that an update helps.
- Say after a save, in the history and before going back which apps wait and why, never as a choice of the person.
- Say before and after a run that an app of the setup waits and that the run leaves it alone.
- Name before and after a run the settings that stay in the save, with the reason that the engine gives in `staying[]`.

## Capabilities

### New Capabilities

- `waiting-apps`: what the app says of an app that is in no list of a save because nobody can tell whether the person left it out.
- `settings-that-stay`: what the app says of settings that no run writes on this computer.

### Modified Capabilities

- `capture-artifact-flow`: the version check of a setup knows version 3.

## Impact

`src-tauri/engine-core/src/cmd.rs`, `src/lib/saves-answer.ts`, `src/lib/save-words.ts`, `src/lib/engine-warnings.ts`. The engine that writes such saves and this app are released together.
