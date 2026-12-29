# account-ui Specification

## Purpose

Defines the rows about Endstate Cloud in the box "Your saves" of the settings. Covers visibility, subscription status display, sign-out, and GDPR account deletion (per hosted-backup contract §12). The rows are gated on engine support for hosted backup.

## Requirements

### Requirement: Account rows in settings

The box "Your saves" SHALL have rows about the account when `capabilities.features.hostedBackup.supported === true`. For a person who is signed in they SHALL show the email, the space that is used, the plan of a managed service, and the actions "Sign out", "See your saves", "Manage it" and "Delete it". While nobody knows whether the person is signed in, one row SHALL say so and claim neither.

#### Scenario: Signed in
- **GIVEN** the user is signed in
- **WHEN** they navigate to settings
- **THEN** a row reads "Signed in as" with `status.email`
- **AND** the row "Your plan" says what `status.subscriptionStatus` is
- **AND** "Manage it" invokes `endstate backup browser-session`, composes `${accountUrl}?session=${sessionToken}`, and opens the resulting URL via the OS shell (matching the backup-pane Manage flow; see hosted-backup contract §5)
- **AND** while the engine round-trip is in flight the button shows that it works and takes no second press

#### Scenario: Signed out
- **GIVEN** the user is signed out
- **WHEN** they navigate to settings
- **THEN** a row says "You are not signed in" with "Sign in"
- **AND** for Endstate Cloud the row "A purchase code" leads to the form for it
- **AND** no row about copies, space, plan or deletion is there

#### Scenario: Unsupported
- **GIVEN** the engine does not advertise `features.hostedBackup.supported`
- **WHEN** they navigate to settings
- **THEN** no row about the account is rendered

#### Scenario: A service that is not Endstate Cloud
- **GIVEN** the service is self-hosted or of unknown make
- **WHEN** the rows are shown
- **THEN** they do not name Endstate Cloud, a plan or a purchase code

#### Scenario: Manage handoff AUTH_REQUIRED
- **GIVEN** the engine reports `AUTH_REQUIRED` from the `backup browser-session` call
- **WHEN** the click handler catches the error
- **THEN** it does NOT call `openExternal`
- **AND** it invokes `onAuthLost` (when wired by the parent); the parent routes to the inline re-auth dialog

#### Scenario: Manage handoff backend failure
- **GIVEN** the engine returns a non-AUTH_REQUIRED error from `backup browser-session`
- **WHEN** the click handler catches the error
- **THEN** it shows a friendly toast via `friendlyBackupError`
- **AND** no URL is opened

### Requirement: Sign out

The Sign out button SHALL invoke `endstate backup logout`, on success show a toast "Signed out" and route the user to the auth pane.

#### Scenario: Sign out success
- **GIVEN** the user clicks Sign out in the settings
- **WHEN** `backupLogout` returns `success: true`
- **THEN** a toast displays "Signed out"
- **AND** the app routes to the auth pane

### Requirement: Account deletion confirmation

"Delete it" in the row "Your account" SHALL open a modal that requires the user to type their email address before the Confirm button "Delete it" enables. The Confirm action SHALL invoke `endstate account delete --confirm` and on success route to a signed-out state.

#### Scenario: Confirm disabled until email matches
- **GIVEN** the delete account modal is open
- **AND** `status.email = "user@example.com"`
- **WHEN** the user types `user@example.co`
- **THEN** the Confirm button remains disabled

#### Scenario: Confirm enables on exact match
- **GIVEN** the delete account modal is open
- **AND** `status.email = "user@example.com"`
- **WHEN** the user types exactly `user@example.com`
- **THEN** the Confirm button enables

#### Scenario: Successful deletion
- **GIVEN** the user has typed their email exactly
- **WHEN** they click Confirm
- **THEN** the GUI calls `accountDelete()` (engine auto-passes `--confirm`)
- **AND** on success shows a toast "Account deleted"
- **AND** routes to a signed-out state
- **AND** the user can attempt to sign up again with the same email

#### Scenario: Modal copy
- **GIVEN** the delete account modal is open
- **WHEN** the modal renders
- **THEN** the body text says that the account, the subscription and all saves there are deleted, that this cannot be undone, and that the saves on this computer stay
- **AND** "Keep it" and Escape close it without a call
