## Why

The engine takes a save as its archive in every command that the app gives a setup to, and says so with `features.profileArchives`. The app still unpacked a save file itself when a person added one, and kept the unpacked folder. So two programs read the same file format, each by its own rules.

## What Changes

- The app adds a save through the engine's own check. It copies the file into the folder of the saves under a temporary name that ends in the file's own ending, gives the copy to `profile inspect`, and gives it its name with a rename that replaces nothing. After the rename it says that it added the file, whatever the list then shows. When the engine refuses the copy, the app removes it and shows the engine's message and advice, both whole.
- Browse, drop and double-click use one function for this. A save that lies in the folder of the saves already is not added once more: the list shows it first.
- The list of saves shows every `.endstate` and `.zip` file in the folder at once, by its name. After that it asks `profile validate` about one file at a time, on a thread that is not the window's, and keeps the answer while the file's path, size and time stay the same. A file that the engine refuses keeps its row, with the engine's message below its name. An online-only file is not opened and is listed by name.
- Deleting a save file removes that file alone.
- "See what is inside" takes the summary of a save file from `profile inspect`, the package list too.
- With an engine that lacks `features.profileArchives`, the app refuses a save file and says that the engine is too old. When the engine did not say what it can do, the app says that. In both cases it writes nothing, and it does not unpack the file.
- The words after an import say that Endstate added the file, and that it does not look for commands in the settings of a save. The row of a Home Manager part says that setting it up runs program code that the setup names, or what Endstate does not check.
- **BREAKING** for the native commands of the app: `extract_zip_profile` and `import_zip_from_base64` go. The app names no archive library among its dependencies.

**Not in this change:** plain setup files (`.json`, `.jsonc`, `.json5`) and the app's own validator for them stay as they are. A setup that was added earlier stays a folder until its save file is added again. Engine calls outside the import and the list stay where they run today. The summary of a setup already comes from `profile inspect`; `fix-profile-contents-accuracy` holds that requirement.

## Capabilities

### Modified Capabilities

- `capture-artifact-flow`: the import of a save file is a copy, the engine's `profile inspect` of that copy, and a rename that replaces nothing.
- `gui-thin-layer`: the app does not read the content of a save and names no archive library.

## Impact

- Changed: `src-tauri/engine-core/src/cmd.rs`, `src-tauri/engine-core/src/storage.rs`, `src-tauri/engine-core/src/bridge.rs`, `src-tauri/src/lib.rs`, both `Cargo.toml` files and `Cargo.lock`; `src/lib/dropped-profile-import.ts`, `src/lib/import-errors.ts`, `src/lib/engine-exec.ts`, `src/lib/apply-capabilities.ts`, `src/file-discovery.ts`, `src/lib/profile-metadata.ts`, `src/lib/profile-packages.ts`, `src/lib/restore-entries.ts`, `src/components/app/setup/setup-start.tsx`, `src/components/app/intent/profile-contents-modal.tsx`, `src/App.tsx`, `docs/ux-language.md`.
- Engine: this needs a release with `features.profileArchives`. The engine repository holds its contract, in the change of the same name.
