# Match the corrected design

## Why

The design of the app was corrected on 2027-01-01. Most corrections change words and the look of a page, and no
requirement. Some contradict a requirement or add a behaviour that no requirement names. The most important one is about
the recovery key: after a sign-up that ended early, the app showed a message with the path of a file, and a person whose
recovery key could not be read had no way on.

## What Changes

- The recovery-key dialog has a state for a file that cannot be read, one for a file that is damaged, and one for a file
  that is gone. Each leads on, as an exception to the rule of two saves.
- The start page has a line for a recovery key that is still in a file, in place of a message in the corner. Its button
  opens the dialog. A damaged file has no line.
- The dialog and each saved copy name the account and the day of the key, and each key has its own default file name.
- Nothing says that an account works when its sign-up may not have finished, or that a key is lost when only its file is
  gone.
- A message about the file gives its name and has a button that shows it, in place of a path.
- After an undo that is over, the page has no Back. "Done" is the way on.
- The reminder of what no save holds stands below the buttons of the result of a setup.
- The person can delete an online save from Set up, and can open the save of a cut-off setup again from the history.
- macOS opens `.endstate` files with Endstate. This replaces a non-goal of `endstate-file-extension`.
- An empty history and the question before an update have the words of the design.

## Decisions

- **A way on without two saves.** The contract asks for two saves before the person goes on, so that nobody skips the key.
  A file that gives no key leaves nothing to save, and a dialog without a way out would keep the person from an account
  that works. So this state alone leads on. The file stays, and nothing says that the key is kept.
- **A file that is gone is not a lost key.** The design has one title for a damaged file and for a file that is gone. The
  person can have moved the file, and then the key still works. The dialog says that instead.
- **No way out by a new account.** A person who lost the key of a new, empty account could delete the account and sign up
  again. The dialog does not offer this. An account that was bought with a code may differ, and nobody has checked that it
  can be made again.

## Impact

- Affected specs: `auth-ui`, `flow-selector-entry`, `cross-os-desktop-setup`, `setup-screen`, `kept-saves`, `update-apps`,
  `endstate-file-extension`
- Some of the changed requirements are in changes that are not archived yet: `add-manage-this-computer`,
  `describe-cross-os-setup`, `say-what-stayed-behind`, `keep-the-save-current` and `update-apps-from-manage`. Archive this
  change after them.
- Affected code: `src/components/app/auth/`, `src/components/app/intent/`, `src/components/app/setup/`,
  `src/components/app/save/`, `src/components/app/manage/`, `src/App.tsx`, `src-tauri/engine-core/src/cmd.rs`,
  `src-tauri/src/lib.rs`, `src-tauri/tauri.macos.conf.json`
