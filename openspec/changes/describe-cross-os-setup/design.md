## Context

The engine resolves package identities, discovery sources, platform support, settings and rollback. The desktop app uses the existing capture and setup screens for these results.

## Decisions

- Stage the native sidecar with Tauri. Read the packaged catalogue from Tauri's resource directory. Point the engine at the same user state directory as the CLI.
- Keep each destination profile's choices in private local app data. Pass the file to the engine when it advertises support for the flag.
- Refresh the dry-run apply result after a choice changes. Keep the existing per-module settings selection. Consent to a package match does not select settings.
- Use the run ID from the apply result for both undo commands. Let the engine decide whether the run is eligible when it previews and executes undo.
- Keep the Windows release path. Linux promotion requires signed AppImage and deb proof. Fedora RPM smoke evidence covers the local runtime and does not qualify a public distribution target.
