## Why

A save holds app settings, and a person carries it on a stick or sends it by mail. Anyone who gets the file can read it. The engine can put a password on a save with `lock` and open it with `unlock`, and the app has no way to either.

## What Changes

- The app knows whether the engine has `lock` and `unlock`. Without both it offers no password, and a file that has one asks for an update.
- The app knows a file with a password by its first line, at each way in: the file dialog, a drop, a double-click and the list of saves.
- A save with a password is captured into the cache of the app as before, and the engine writes the locked file straight to the chosen place. The kept save and the daily save use the ordinary capture.
- That readable capture goes when the person leaves the save, when a new look replaces it and when the app ends, and after a crash at the next start. The same holds for a save without a password.
- The password goes to the engine on standard input only. It is in no argument, environment, file, log or store.
- A file with a password opens into a folder of its own in the local data of the app. That folder goes when the person leaves the save or closes the app, and after a crash at the next start. After a setup began it stays until the person removes it. Another try after a setup that was cut off uses it without the password, and a later save can need it after a setup with settings of Home Manager. An undo does not need it: the engine has its own copies for that.
- At its end the app stops only a lock or an opening. A look that reads the save gets a short time, and then ends and cleans up without the app.
- The app refuses a place for a file in a folder that it empties itself, before the engine writes anything.
- The checks of a new password and each way in which the work can fail are one model for the screens.

- A page asks for a password after Save and before anything is written. One press goes on without one. The app remembers a no only for a folder that is known to lie on the own disk of this computer. It asks again for another place, for a folder that moved to another drive or to a service that its path shows, and for a login that the engine found.
- The page after a save says how the file opens, what is not in it, and that it is locked when it is. The two quiet lines at its end, "What else?" and "Save another copy" are gone.
- A file with a password opens the page that asks for it. That page says whether the password, the file or the disk is the reason when the save does not open. When the engine gave no answer, it says that too little memory is often the reason.
- The page after a save names each file without a password that this page wrote since the app started, in which the engine found a login and which is still there. It can delete one in the folder of the saves, and shows one in another folder. While the scheduled checks are on, a save with something left out does not take the place of their file, because they would then compare less than the whole computer and say nothing of the rest. So the person gets a second file and a button that deletes the first one, and the question says that the checks go off with it. While the checks are off, no file is theirs, and "Replace it" works.
- The text copy of a recovery key has the warning of the engine, and a line that a person wrote beside the key does not hide the key.
- The page for a password is one of the app. The dialog of macOS that asks for a password is for the one of a Mac account, and cannot show two fields that are checked while a person types.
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

- New: `src/components/app/save/save-lock.tsx`, `src/components/app/save/save-logins.tsx`, `src/lib/save-logins.ts`, `src/lib/saves-beside.ts`, `src/lib/locked-save.ts`, `src/lib/captures.ts`, `src/lib/own-disk.ts`, `src/lib/opened-saves.ts`, `src/lib/use-locked-save.ts`, `src-tauri/engine-core/src/opened_saves.rs`, `src-tauri/engine-core/src/ending.rs`.
- Changed: `src/components/app/intent/save-flow.tsx`, the page after a save, `src/App.tsx`, the ways in to a save, `src-tauri/src/lib.rs`, `src-tauri/engine-core/src/bridge.rs` and `cmd.rs`.
- Engine: this needs 2.49.0, the first release with `lock` and `unlock`. With an older one the app offers no password. The engine repository holds their contract, in the change of the same name.
