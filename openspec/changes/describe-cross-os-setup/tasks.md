## 1. Runtime and desktop flow

- [x] 1.1 Resolve the native sidecar and catalogue and use the CLI's user state location.
- [x] 1.2 Use platform paths for capture, local profiles and run artifacts.
- [x] 1.3 Present engine-owned matches and settings and save explicit destination choices.
- [x] 1.4 Pass the same choices to apply and verify and preview undo for the recorded run.

## 2. Acceptance and release

- [ ] 2.1 Prove Linux package resource lookup and sidecar launch in a local Fedora smoke. No recorded evidence yet.
- [x] 2.2 Exercise the desktop flow in Chromium against a hand-written engine mock.
- [ ] 2.3 Verify the full lifecycle with the integrated engine in signed AppImage and deb packages, including where a deb installs the sidecar so it does not shadow a CLI install.
- [ ] 2.4 Verify all Linux updater assets before authorising public Linux delivery.
- [ ] 2.5 Run setup, verify and run undo on Windows against the released engine, and check that an app update keeps the run undo history. Passing it removes the Windows hide on run undo.
- [ ] 2.6 Run setup, verify and run undo on macOS against the released engine before advertising macOS desktop parity.
