## Why

A save holds app settings, and a person carries it on a stick or sends it by mail. Anyone who gets the file can read it. The engine can put a password on a save with `lock` and open it with `unlock`, and the app has no way to either.

## What Changes

- The app knows whether the engine has `lock` and `unlock`. Without both it offers no password, and a file that has one asks for an update.
- The app knows a file with a password by its first line, at each way in: the file dialog, a drop, a double-click and the list of saves.
- A save with a password is captured into the cache of the app as before, and the engine writes the locked file straight to the chosen place. The kept save and the daily save use the ordinary capture.
- A file with a password opens into a folder of its own in the local data of the app. That folder goes when the person leaves the save or closes the app, and after a crash at the next start. After a setup began it stays until the person removes it, because apps can link to files in it.
- The checks of a new password and each way in which the work can fail are one model for the screens.

- A page asks for a password after Save and before anything is written. One press goes on without one. The app remembers a no for this computer as the place, and asks again for another place and for a login that the engine found.
- The page after a save says how the file opens, what is not in it, and that it is locked when it is. The two quiet lines at its end, "What else?" and "Save another copy" are gone.
- A file with a password opens the page that asks for it. That page says whether the password, the file or the disk is the reason when the save does not open. When the engine gave no answer, it says that too little memory is often the reason.
- The page after a save names a file from before that still holds a login, and can delete it there. While the scheduled checks are on, a save with something left out does not take the place of their file, because they would then compare less than the whole computer and say nothing of the rest. So the person gets a second file and a button that deletes the first one, and the question says that the checks go off with it. While the checks are off, no file is theirs, and "Replace it" works.
- The text copy of a recovery key has the warning of the engine, and a line that a person wrote beside the key does not hide the key.
- Each result of a setup from such a save names the readable copy, and so do the settings, until the person removes it.

The requirements for `save-screen` and `capture-artifact-flow` change what `save-apps-on-one-screen` adds, so that change is archived first.

## Capabilities

### New Capabilities

- `locked-save`: a save with a password, from the capture to the setup.
- `open-a-locked-save`: the question for the password, and the readable copy after a setup.

### Modified Capabilities

- `save-screen`: what the page after a save says.
- `capture-artifact-flow`: the buttons of that page.
- `auth-ui`: which text holds a recovery key, and the warning in its copy.

## Impact

- New: `src/components/app/save/save-lock.tsx`, `src/components/app/save/save-logins.tsx`, `src/lib/save-logins.ts`, `src/lib/saves-beside.ts`, `src/lib/locked-save.ts`, `src/lib/opened-saves.ts`, `src/lib/use-locked-save.ts`, `src-tauri/engine-core/src/opened_saves.rs`.
- Changed: `src/components/app/intent/save-flow.tsx`, the page after a save, `src/App.tsx`, the ways in to a save, `src-tauri/src/lib.rs`, `src-tauri/engine-core/src/bridge.rs` and `cmd.rs`.
- Engine: this needs a release with `lock` and `unlock`. The engine repository holds their contract, in the change of the same name.
