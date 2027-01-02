## 1. Below the screens

- [x] 1.1 Offer a password only when `capabilities` names `lock` and `unlock`.
- [x] 1.2 Know a locked file by its first line at each way in.
- [x] 1.3 Let the engine write the locked file straight to the chosen place, and keep the ordinary capture for the kept save.
- [x] 1.4 Open a locked file into a folder of its own, and remove the folder when nothing needs it.
- [x] 1.5 Give the screens one model for the checks and the failures.
- [x] 1.6 Replace a file only by a new one that is locked and checked, in one rename.

- [x] 1.7 Remove the readable capture when the person leaves the page, at a new look and at the end of the app.
- [x] 1.8 Let a no count only for a folder on the own disk.
- [x] 1.9 Stop only a lock or an opening at the end of the app, and delete no file that is finished.
- [ ] 1.10 Pin engine 2.49.0 in `ENGINE_VERSION`, and let `locked-save-windows` and `locked-save-linux` run without `engine-ref`.

## 2. Screens

- [x] 2.1 The choice of a password on the page of a save, with the words before and after.
- [x] 2.2 The question for the password of a file, in place of the line that says that the app cannot ask yet.
- [x] 2.3 The line about a readable copy after a setup, with the button that removes it.

## 3. Proof

- [ ] 3.1 Save with a password, and open the file on another computer, with the app on Windows and on Linux. `bundle-check` does this in `locked-save-windows` and `locked-save-linux`; the result counts with the pinned engine of 1.10.
- [x] 3.2 Tell the engine the path of the locked file with `saves keep`, once the engine takes it.
