## Why

A save holds app settings, and a person carries it on a stick or sends it by mail. Anyone who gets the file can read it. The engine can put a password on a save with `lock` and open it with `unlock`, and the app has no way to either.

## What Changes

- The app knows whether the engine has `lock` and `unlock`. Without both it offers no password, and a file that has one asks for an update.
- The app knows a file with a password by its first line, at each way in: the file dialog, a drop, a double-click and the list of saves.
- A save with a password is captured into the cache of the app as before, and the engine writes the locked file straight to the chosen place. The kept save and the daily save use the ordinary capture.
- A file with a password opens into a folder of its own in the local data of the app. That folder goes when the person leaves the save, and at the next start at the latest. After a setup began it stays until the person removes it, because apps can link to files in it.
- The checks of a new password, the reason to suggest one, and each way in which the work can fail are one model for the screens.

**Not in this change:** the screens, which follow from a design. Until the screen that asks for a password is there, a file with one shows a line that says so.

## Capabilities

### New Capabilities

- `locked-save`: a save with a password, from the capture to the setup.

## Impact

- New: `src/lib/locked-save.ts`, `src/lib/opened-saves.ts`, `src/lib/use-locked-save.ts`, `src-tauri/engine-core/src/opened_saves.rs`.
- Changed: `src/App.tsx`, the ways in to a save, `src-tauri/src/lib.rs`, `src-tauri/engine-core/src/bridge.rs` and `cmd.rs`.
- Engine: this needs a release with `lock` and `unlock`. The engine repository holds their contract, in the change of the same name.
