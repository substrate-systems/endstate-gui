# Match the corrected design

## Why

The design of the app was corrected on 2027-01-01. Most corrections change words and the look of a page, and no
requirement. One of them contradicts a requirement: after a sign-up that ended early, the app showed a message with the
path of a file, and a person whose recovery key could not be read had no way on.

## What Changes

- The recovery-key dialog has a state for a file that cannot be read, and one for a file that is damaged or gone. Each
  leads on.
- The start page has a line for a recovery key that is still in a file, in place of a message in the corner. Its button
  opens the dialog.
- Neither says that an account works when its sign-up may not have finished.

## Impact

- Affected specs: `auth-ui`
- Affected code: `src/components/app/auth/`, `src/App.tsx`, `src/components/app/intent/intent-landing.tsx`,
  `src-tauri/engine-core/src/cmd.rs`
