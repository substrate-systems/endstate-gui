## Why

A Linux setup done through the app left several screens that read false or offered an action that does nothing: the Reports page listed each saved run twice, Undo changes said "Nothing to undo" after a native setup, deleting a bundle left its folder behind, setting rows showed module ids, a damaged bundle or an uncreatable folder gave a wrong or technical line, and the package undo carried engine terms.

## What Changes

- Reports lists each saved run once, with copy and open actions on the row.
- Undo changes falls back to the newest setup's undo preview when the restore journal is empty, and the package undo says what happens in plain words.
- Deleting a profile removes the folder the profile owns, never a path outside the setups folder.
- Setting rows and the settings toggle name the app, not `apps.<id>`.
- A bad bundle gets one plain line, and the log keeps the detail.
- A storage folder that cannot be created says so, and a folder that takes no files is refused through a real write check.
- The host command `engine_run` is removed (see `remove-engine-run-command`).

## Capabilities

### New Capabilities

- `saved-runs-list`: one row for each saved run on Reports.
- `undo-changes-entry`: Undo changes reaches the newest setup's undo preview.
- `profile-deletion`: a profile delete removes what the profile owns.
- `setting-row-names`: setting rows name the app.
- `storage-folder-refusals`: plain refusals for a bad bundle and an unusable storage folder.

### Modified Capabilities

<!-- None. -->

## Impact

- `src/App.tsx`, `src/components/app/intent/*`, `src/lib/rollback-newest-run.ts`, `src/lib/profile-metadata.ts`.
- `src-tauri/engine-core/src/{cmd,storage,bridge}.rs` and `src-tauri/src/lib.rs` (new `delete_profile` command).
