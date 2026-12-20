## 1. Runtime and desktop flow

- [x] 1.1 Resolve the native sidecar and catalogue and use the CLI's user state location.
- [x] 1.2 Use platform paths for capture, local profiles and run artifacts.
- [x] 1.3 Present engine-owned matches and settings and save explicit destination choices.
- [x] 1.4 Pass the same choices to apply and verify and preview undo for the recorded run.

## 2. Acceptance and release

- [x] 2.1 Prove Linux package resource lookup and sidecar launch in a local Fedora smoke. Evidence: on Fedora, the extracted tree of the CI-built AppImage started through its `AppRun` under XWayland with an isolated home. A logging wrapper around the packaged `endstate-engine` recorded `capabilities`, `report`, `backup status` and `schedule status`, each with `ENDSTATE_ROOT` at the packaged `usr/lib/Endstate/engine` and exit 0. The deb was not launched; Tauri resolves its resources through the same `../lib/Endstate` lookup. The AppImage forces `GDK_BACKEND=x11`, so on Wayland it needs XWayland (`DISPLAY`).
- [x] 2.2 Exercise the desktop flow in Chromium against a hand-written engine mock.
- [ ] 2.3 Build and sign the AppImage and deb in the release workflow, then verify the full lifecycle from the installed packages: install, setup, verify, run undo, upgrade and removal. Check that an installed deb leaves `endstate` resolving to a CLI install, that the deb's package name `endstate` cannot collide with a CLI package, and that a schedule registered from the AppImage does not point at its temporary mount path.
- [ ] 2.4 Publish signed Linux updater artifacts and their `latest.json` entries, and verify them before authorising public Linux delivery.
- [ ] 2.5 Run setup, verify and run undo on Windows against the released engine, and check that an app update keeps the run undo history. Passing it removes the Windows hide on run undo.
- [ ] 2.6 Run setup, verify and run undo on macOS against the released engine before advertising macOS desktop parity.
