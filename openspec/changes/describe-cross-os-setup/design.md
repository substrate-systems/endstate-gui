## Context

The engine resolves package identities, discovery sources, platform support, settings and rollback. The desktop app uses the existing capture and setup screens for these results. The CLI is the source of truth: the GUI shows the engine's outcome on the setup card, and the overview maps that outcome to a status without reading warnings or reasons.

## Decisions

- Stage the native sidecar `endstate` with Tauri and read the packaged catalogue from Tauri's resource directory. The staging script and the Windows installer audit require the catalogue, because alternatives and native package mappings read from it. The installer clears `engine\modules`, `engine\catalog` and `engine\bundles` on an in-place upgrade. Bundles stay optional.
- On Linux and macOS, point the engine at the same user state directory as the CLI, so the CLI and the app see the same profiles and run history. The adapter copies the engine's state-directory rules; a state path reported by the engine would remove that copy. On Windows the engine keeps its state in the install directory as before.
- Keep each destination profile's choices in private local app data, keyed by a hash of the raw profile path, because the engine owns no per-destination store. A moved profile, or a Windows path spelled with other case, loses its choices. Pass the file to the engine when it advertises the flag. Merge an app's choice and its playback device, because the engine accepts both together. "Keep current output" is no choice: the setting stays skipped and the run is `partial`, as the engine reports.
- Refresh the dry-run apply after a choice changes. Each change reruns the full dry run in series.
- Use the run ID from the apply result for undo. The engine decides eligibility. Run undo reverses the apps and portable preferences of one run. Restored configuration files stay with Undo settings, so the result screen offers both and says which covers what. Files that Home Manager activated stay as they are.
- Run undo is hidden on Windows, decided from the engine's reported host OS (offered only for a known Linux or macOS engine), until task 2.5 passes on a real Windows engine run. The engine's Linux and macOS undo lanes have their own tests, but Windows package uninstall has not run end to end, and confirming an undo uninstalls packages. An unknown host OS hides it too, so a failed capabilities read never offers it. Undo settings stays.
- After a confirmed undo that fails, ends `partial` or returns no result, the card offers a new preview, and the engine decides whether the run is still outstanding. An undo that succeeds with a kept preference ends as partially completed with no retry, because keeping it is the engine's decision and the engine closed the run; a kept preference beside a failed revert is a failure and gets the retry. Every confirmation still follows a successful preview of the same run.
- Render the engine's `message` for an action when it sends one. Setting results carry a reason code, so a GUI table of codes is the fallback.
- Verify passes `--no-restore` when the setup did not restore settings, and `--restore-filter` with the restored modules after a partial restore, so unapplied settings are not reported as drift. A verify that no setup preceded, such as the start-up check, covers the whole profile. Skipped rows are listed and counted, not folded into "incomplete".
- The overview shows an unknown outcome as needing review, a partial live run with no failure as a warning, and a failed item as an error. A missing result envelope is an error, never success.
- The manual cloud push is not offered for a transfer, because the reduced file would become the latest hosted backup.
- An unreadable choices file no longer stops the app. The start-up verify runs without the choices and warns; the setup preview for that profile reports the error, and there is no in-app recovery.
- The catalogue is staged from a source checkout at the engine tag. The engine's per-OS release archives would match the sidecar exactly; moving to them is a follow-up. A distinct deb sidecar name is the alternative to `endstate`, which may shadow a CLI install; task 2.3 decides it.
- A Fedora smoke has no recorded evidence yet (task 2.1), so Linux promotion waits for signed AppImage and deb proof.

## Follow-ups

Engine: a `message` on every setting result; Home Manager revert in run undo; the user state directory and the profiles directory reported in `capabilities`, which the GUI follow-up for the copied path rules needs. GUI: a clear-saved-choices action that also covers an unreadable choices file, batching of choice refreshes, a Windows state root, the engine's reported state and profile paths instead of the copies in `engine_adapter.rs` and `cmd.rs`, passing the choices file to scheduled checks, and the scheduled command's state root on Linux before the Linux promotion.

Known limits: an engine without the verify flags (a PATH engine older than v2.35.1) leaves the old drift report after a restore-off setup, and the app does not say so. The main setup preview does not read `outcome`.
