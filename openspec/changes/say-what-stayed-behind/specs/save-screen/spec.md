## ADDED Requirements

### Requirement: The receipt warns when the save could be incomplete

The Save receipt SHALL summarise unread sources, apps and settings in one warning using the capture result that wrote the file. It SHALL name sources in plain words and show a count where the answer identifies which apps or groups of settings it could not read.

#### Scenario: A whole source and individual apps could not be read

- **WHEN** capture reports a failed source and unread apps
- **THEN** the receipt names the source and counts the unread apps by source
- **AND** it shows no package or source IDs and gives no app count for a source failure alone

#### Scenario: Several warnings concern the same group of settings

- **WHEN** capture reports more than one unread preference or file in a group
- **THEN** the warning counts the group once

#### Scenario: Setup has no capture record

- **WHEN** the engine does not provide recorded completeness in the setup preview, including for a shared save
- **THEN** the setup shows no warning about what the old capture could read
