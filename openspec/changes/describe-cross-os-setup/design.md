## Context

The engine resolves package identities, discovery sources, platform support, settings and rollback. The desktop app uses the existing capture and setup screens for these results.

## Decisions

- Stage the native sidecar with Tauri. Read the packaged catalogue from Tauri's resource directory. On Linux and macOS, point the engine at the same user state directory as the CLI. On Windows the engine keeps its state under the app's engine resource directory, as before; the CLI does not see GUI runs there.
- Keep each destination profile's choices in private local app data. Pass the file to the engine when it advertises support for the flag.
- Refresh the dry-run apply result after a choice changes. Keep the existing per-module settings selection. Consent to a package match does not select settings.
- Use the run ID from the apply result for both undo commands. Let the engine decide whether the run is eligible when it previews and executes undo.
- Keep the Windows release path. Linux promotion requires signed AppImage and deb proof. A Fedora RPM smoke has no recorded evidence yet (task 2.1) and would not qualify a public distribution target.
- Run undo reverses the apps and portable preferences of one run (`rollback`). Restored configuration files stay with Undo settings (the revert journal), so the result screen offers both and says which covers what. The alternative, one button for both, needs an engine command that does not exist.
- Render the engine's `message` for an action when it sends one. Setting results carry only a reason code, so a GUI table of codes is the fallback for them. The alternative is an engine `message` on every setting result; ask for it as a follow-up in the engine repository.
- Show the engine's outcome as sent, except for one case: when the engine reports `partial` only because settings were left unrestored (`restore_disabled`), which is the person's choice, the GUI shows the setup as complete and keeps the skipped rows with their reason. Any other skip or failure keeps `partial`. The engine contract's list of partial-making warnings is copied into the GUI as a closed set. Ask the engine for a distinct outcome for chosen skips, which would remove that copy, and for verify to honour the restore filter.
- Store destination choices in the GUI's local app data, keyed by a hash of the raw profile path, because the engine takes the file as an argument and owns no per-destination store. Moving a profile, or a Windows path spelled with other letter case or slashes, drops its saved choices. The alternatives are a file beside the profile, or a hash of the normalised key already used for the schedule baseline; the second survives a Windows spelling change and would need a migration of existing files.
- Resolve the Unix state directory in the desktop adapter with the same rules as the engine. The alternative is a state path the engine reports.
- Offer "Keep current output" as no choice: the setting stays skipped and the run is `partial`, as the engine reports.
- Every live apply returns a run ID on every OS, so run undo would reach Windows. Confirming it uninstalls the run's winget and Chocolatey apps after a preview. Only a hand-written mock has exercised it. The Windows app therefore hides run undo (`isWindowsHost`) until task 2.5, the real-engine Windows run, passes; Undo settings stays. Removing the hide is a one-line change that task 2.5 owns.
- A preview that cannot run is headlined "Undo preview unavailable", and a preview that switches a native package generation says that the switch removes packages the preview does not name.
- The staging script requires the engine's catalogue, because alternatives and native package mappings read from it and a missing file silently removes those choices. Bundles stay optional.
- Name the sidecar `endstate`, as Tauri's `externalBin` does. A deb then installs it beside the app binary and may shadow a CLI install on PATH. A distinct sidecar name is the alternative; task 2.3 decides it with the packaged result.
- Open follow-ups: the verify card should name the skipped app rows the engine returns; verify after a restore-off run needs the engine to honour the restore filter and a reason code for its drift rows; an unreadable choices file no longer stops the app starting, but the setup preview for that profile reports it with no in-app recovery; Windows engine state lives in the install directory, so task 2.5 checks that an update keeps run undo history and a state root for Windows is a follow-up; each choice change reruns the full dry run in series; the dev bridge sets no state root.
- Linux and macOS profiles now live where the engine puts them, so the CLI and the app see the same files. The app's own run bundles stay under the profiles directory.
- An unknown apply, capture or verify result stays unknown on screen, and a missing result envelope is never counted as success through the exit code.
- The manual cloud push is not offered for a transfer, because the reduced file would become the latest hosted backup and could evict a full one. The overview shows a `partial` setup as a warning, not an error.
- The installer clears `engine\catalog` and `engine\bundles` on an in-place upgrade, as it already clears `engine\modules`, so an upstream deletion cannot survive.
- Merge a source ID's app choice and playback device in the GUI, because the engine accepts a device with the lossy and non-free approvals and the GUI previously replaced the whole object.
- The Windows desktop installer packages the catalogue from the engine release tag; CI stages it from a source checkout at that tag, and a local build uses the sibling checkout at any commit, so a dev build may pair a pinned sidecar with a newer catalogue.
- The catalogue comes from a source checkout at the engine tag, not from the per-OS archives the engine release publishes with a catalogue seal. Those archives are the live alternative and would give task 2.3 a verified catalogue that matches the sidecar; moving to them is a follow-up.
- Saved destination choices live in the app's data, so a CLI apply or verify of the same profile does not see them.
- Home Manager files activated on Linux are reverted by neither run undo nor Undo settings; the engine reactivates Home Manager only with `rollback --to`. The run undo copy names configuration files restored by the setup, and this gap is a follow-up to verify.
- The overview shows a result with no envelope as an error with the unknown message as its detail, not as a separate unknown state.
- The Windows hide on run undo says nothing about Linux and macOS being proven: tasks 2.1, 2.3 and 2.6 gate the same claim there, and today only the Windows build ships.
- The start-up verify warns with a toast when saved choices cannot be read, then runs without them.
- The start-up verify keys saved choices by the profile path, the same key the setup preview hashes, and not by the profile name.
- Run undo availability on Windows is decided from the user agent. The alternative is an OS value from Tauri or the engine; it is a follow-up.

