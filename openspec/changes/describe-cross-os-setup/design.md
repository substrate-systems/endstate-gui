## Context

The engine resolves package identities, discovery sources, platform support, settings and rollback. The desktop app uses the existing capture and setup screens for these results.

## Decisions

- Stage the native sidecar with Tauri. Read the packaged catalogue from Tauri's resource directory. Point the engine at the same user state directory as the CLI.
- Keep each destination profile's choices in private local app data. Pass the file to the engine when it advertises support for the flag.
- Refresh the dry-run apply result after a choice changes. Keep the existing per-module settings selection. Consent to a package match does not select settings.
- Use the run ID from the apply result for both undo commands. Let the engine decide whether the run is eligible when it previews and executes undo.
- Keep the Windows release path. Linux promotion requires signed AppImage and deb proof. A Fedora RPM smoke has no recorded evidence yet (task 2.1) and would not qualify a public distribution target.
- Run undo reverses the apps and portable preferences of one run (`rollback`). Restored configuration files stay with Undo settings (the revert journal), so the result screen offers both and says which covers what. The alternative, one button for both, needs an engine command that does not exist.
- Render the engine's `message` for an action when it sends one. Setting results carry only a reason code, so a GUI table of codes is the fallback for them. The alternative is an engine `message` on every setting result; ask for it as a follow-up in the engine repository.
- Show the engine's outcome as sent. A setting the user chose not to restore (restore off) or an app the user skipped makes the outcome `partial`, and each row names its reason. Hiding `partial` would claim a result the engine did not report. Ask the engine for a distinct outcome for chosen skips, and for verify to honour the restore filter.
- Store destination choices in the GUI's local app data, keyed by a hash of the raw profile path (not the normalised key used elsewhere), because the engine takes the file as an argument and owns no per-destination store. Moving a profile, or a Windows path spelled with other letter case or slashes, drops its saved choices. The alternative is a file beside the profile.
- Resolve the Unix state directory in the desktop adapter with the same rules as the engine. The alternative is a state path the engine reports.
- Offer "Keep current output" as no choice: the setting stays skipped and the run is `partial`, as the engine reports.
- Windows receives run undo with this change, because every live apply returns a run ID on every OS. Confirming it uninstalls the run's winget and Chocolatey apps after a preview. Task 2.5 holds the real-engine Windows run, which only a hand-written mock has exercised so far.
- A preview that cannot run is headlined "Undo preview unavailable", and a Nix preview that lists no packages says so before it offers confirmation.
- The staging script requires the engine's catalogue, because alternatives and native package mappings read from it and a missing file silently removes those choices. Bundles stay optional.
- Name the sidecar `endstate`, as Tauri's `externalBin` does. A deb then installs it beside the app binary and may shadow a CLI install on PATH. A distinct sidecar name is the alternative; task 2.3 decides it with the packaged result.
- Hash the raw profile path for the choices file. The normalised key already used for the schedule baseline would also survive a Windows spelling change; moving to it is a follow-up that must migrate existing files.
- Open follow-ups: the verify card should name the skipped app rows the engine returns; verify after a restore-off run needs the engine to honour the restore filter and a reason code for its drift rows; an unreadable choices file fails the preview for that profile with no in-app recovery; each choice change reruns the full dry run in series; "Push to Endstate Cloud" still uploads a transfer's reduced file; profile and run-artifact locations on Linux and macOS moved to the engine's; the dev bridge sets no state root.
