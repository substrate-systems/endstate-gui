## ADDED Requirements

### Requirement: Endstate Cloud is the only public name for the managed service

Every user-visible string that names the managed backup service SHALL call it "Endstate Cloud". The GUI SHALL NOT present "Hosted Backup" or "hosted backup" to the user in any pane title, heading, chip, banner, button, toast, error headline, dialog, accessible name, or accessible description. The Endstate product itself SHALL NOT be renamed.

#### Scenario: Pane title

- **WHEN** the user opens the backup pane or the form for signing in
- **THEN** the page title reads `Endstate Cloud` or `Sign in to Endstate Cloud`

#### Scenario: Status chip states

- **WHEN** the status chip renders in the signed-out, active, grace, cancelled, or signed-in-unsubscribed state
- **THEN** it reads `Sign in to Endstate Cloud`, `Endstate Cloud · Active`, `Endstate Cloud · Fix billing`, `Endstate Cloud · Renew`, or `Subscribe to Endstate Cloud` respectively

#### Scenario: Error headlines

- **WHEN** `friendlyBackupError()` maps `SUBSCRIPTION_REQUIRED`, `RATE_LIMITED`, `BACKEND_ERROR`, `BACKEND_UNREACHABLE`, or `BACKEND_INCOMPATIBLE`
- **THEN** the headline names the service `Endstate Cloud`
- **AND** the error code, tone, body, and CTA action for each case are unchanged

#### Scenario: Accessible names are renamed too

- **WHEN** an accessible name or description names the service, such as the quota meter's `aria-label` or the Setup flow's restore CTA
- **THEN** it names the service `Endstate Cloud`

#### Scenario: Engine without the capability

- **WHEN** the bundled engine does not advertise `features.hostedBackup.supported`
- **THEN** the notice reads `Endstate Cloud is not available with the bundled engine. Update Endstate to enable it.`

### Requirement: The rename SHALL NOT reach identifiers or the engine wire contract

The rename is public terminology only. The `hostedBackup` capabilities JSON key, the `EndstateHostedBackupCapability` type, engine command names and flags, file names, module paths, component and function identifiers, `data-testid` values, settings keys, and localStorage keys SHALL remain unchanged, because they are shared with the Go engine or depended on by tests. Code comments that cite the contract document by its filename SHALL remain unchanged, because that filename is unchanged and the citation stays correct.

#### Scenario: Capability key is unchanged

- **WHEN** the GUI reads `endstate capabilities --json`
- **THEN** it still reads `features.hostedBackup.supported`
- **AND** no engine-facing field is renamed

#### Scenario: Test hooks are unchanged

- **WHEN** an e2e spec selects the status chip or the signed-out backup pane
- **THEN** the `data-testid` values `hosted-backup-chip` and `backup-pane-signed-out` still resolve

#### Scenario: Contract citation is retained

- **WHEN** a comment reads "per Hosted Backup contract §10"
- **THEN** it is left as written, because it names `hosted-backup-contract.md`, whose filename did not change

### Requirement: Scheduled auto-push copy SHALL describe fresh capture and upload

The description of the switch for the copy after the daily check SHALL state that it makes a new save when something changed, and copies that save to Endstate Cloud. So it promises nothing for a computer without changes. The phrase "continuous protection" SHALL NOT be used on public settings surfaces.

#### Scenario: Description matches engine behaviour

- **GIVEN** the engine's scheduled auto-push captures local changes before upload
- **WHEN** the auto-push sub-toggle is offered in Settings
- **THEN** its description says that it makes a new save when something changed
- **AND** it says that the save is then copied to Endstate Cloud

#### Scenario: Fresh-capture claim

- **WHEN** the auto-push description renders
- **THEN** it says that a change makes a new save before the copy

#### Scenario: Unchanged setups

- **GIVEN** the scheduled check finds no changes
- **WHEN** the scheduled auto-push runs
- **THEN** nothing is copied, as the words "when something changed" say

#### Scenario: Scheduled setting uses a narrow name

- **WHEN** the Settings surface renders the scheduled drift check
- **THEN** it is called "Check once a day"
- **AND** no public settings surface reuses the phrase "continuous protection"
