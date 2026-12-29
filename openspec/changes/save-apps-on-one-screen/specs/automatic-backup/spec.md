## MODIFIED Requirements

### Requirement: Auto-backup eligibility

Automatic backup SHALL be considered active only when ALL of the following hold:
`capabilities.features.hostedBackup.supported === true`, `backup status` reports
`signedIn === true`, `status.subscriptionStatus === "active"`, the engine advertises
support for `backup push --if-changed`, and the user has opted in
(`settings.autoBackupEnabled === true`). When any condition is false the GUI SHALL NOT
trigger an automatic push and SHALL NOT show the consent prompt.

#### Scenario: All conditions met
- **GIVEN** hosted backup is supported, the user is signed in with an active subscription, the engine advertises `--if-changed`, and `autoBackupEnabled` is true
- **WHEN** the person saves the whole computer to a file
- **THEN** an automatic background push is triggered

#### Scenario: Subscription not active
- **GIVEN** `subscriptionStatus !== "active"`
- **WHEN** the person saves the whole computer to a file
- **THEN** no automatic push is triggered
- **AND** the one-time consent prompt is not shown

#### Scenario: Engine lacks --if-changed capability
- **GIVEN** the engine does not advertise support for `backup push --if-changed`
- **WHEN** an otherwise-eligible save completes
- **THEN** automatic backup stays inactive (no push, no prompt)

#### Scenario: User opted out
- **GIVEN** `settings.autoBackupEnabled === false`
- **WHEN** the person saves the whole computer to a file
- **THEN** no automatic push is triggered

### Requirement: One-time consent prompt

The GUI SHALL show a one-time, non-blocking consent prompt with the enable toggle pre-set
ON the first time an automatic backup would fire for an eligible user who has not yet been
asked (`settings.autoBackupPromptSeen === false`). The GUI SHALL persist the user's
decision to `settings.autoBackupEnabled` and set `settings.autoBackupPromptSeen` so the
prompt is never shown again.

#### Scenario: First eligible capture shows the prompt
- **GIVEN** the user is eligible and `autoBackupPromptSeen === false`
- **WHEN** the person saves the whole computer to a file for the first time
- **THEN** a one-time non-blocking consent prompt appears with the toggle pre-set ON

#### Scenario: Prompt shown at most once
- **GIVEN** `autoBackupPromptSeen === true`
- **WHEN** a subsequent save completes
- **THEN** the consent prompt is not shown again

#### Scenario: Declining turns auto-backup off
- **GIVEN** the consent prompt is shown
- **WHEN** the user switches the toggle off and dismisses it
- **THEN** `autoBackupEnabled` is set to false
- **AND** `autoBackupPromptSeen` is set to true
- **AND** no automatic push is triggered

### Requirement: Automatic backup on capture

A capture that the person saved to a file (and only such a capture) SHALL trigger a background
hosted-backup push of the captured profile when auto-backup is active. A scan alone SHALL NOT
trigger one, and neither SHALL a save that leaves something out. The push SHALL run without the
full `PushProgressDialog`; a subtle inline status indicator SHALL be shown in the receipt
instead. A successful apply SHALL NOT trigger an automatic backup.

#### Scenario: Capture success triggers a background push
- **GIVEN** auto-backup is active
- **WHEN** the person saves the whole computer to a file
- **THEN** a background `backup push --if-changed` is invoked for the captured profile
- **AND** no full progress modal is opened

#### Scenario: A scan sends nothing
- **GIVEN** auto-backup is active
- **WHEN** a scan completes and the person has not saved
- **THEN** no push is triggered and no consent prompt is shown

#### Scenario: Something is left out
- **GIVEN** auto-backup is active
- **WHEN** the person saves with an app or settings left out
- **THEN** no automatic push is triggered, because it would replace the backup of the whole computer

#### Scenario: Apply does not trigger auto-backup
- **GIVEN** auto-backup is active
- **WHEN** an apply completes successfully
- **THEN** no automatic push is triggered

#### Scenario: Inline status during background push
- **WHEN** a background auto-push is in flight
- **THEN** the receipt has one quiet row with the name of the service, which says that it copies the save
- **AND** on success the row says that the save is there on any computer where the person signs in, and no dialog opens

#### Scenario: The online backup has no room
- **WHEN** a copy of the save is refused with `STORAGE_QUOTA_EXCEEDED`, by itself or after the person asked for it
- **THEN** the line below the title of the receipt says that the service is full, with a button that leads to the saves
- **AND** the receipt does not offer the copy that was just refused
