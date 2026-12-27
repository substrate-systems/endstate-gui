## ADDED Requirements

### Requirement: The receipt warns when the save could be incomplete

The Save receipt SHALL use the capture answer that wrote the file. It SHALL title the receipt “Saved, but not everything” when a source, an app or settings that Endstate should have saved could not be read or saved. Settings that it leaves out by rule, for example because they belong to an account, SHALL be listed and SHALL NOT change the title. It SHALL name each item once. It SHALL say that documents, photos, mail, browser bookmarks, browser passwords and app licences are not in the file.

#### Scenario: A whole source and individual apps could not be read

- **WHEN** capture reports a failed source and unread apps
- **THEN** the receipt names the source in plain words and keeps the individual note for each unread app
- **AND** the receipt gives no unread app count

#### Scenario: Several warnings concern the same group of settings

- **WHEN** capture reports `settings_not_saved` and a more specific reason for the same settings
- **THEN** the receipt gives the specific reason where it names the missing settings

#### Scenario: Only settings that Endstate leaves out by rule stay behind

- **WHEN** capture leaves out settings with the reason `account_bound` or `withheld` and reports nothing else
- **THEN** the title says “Saved”, and the receipt lists whose settings stay on this computer

#### Scenario: Setup has no capture record

- **WHEN** the engine does not provide recorded completeness in the setup preview, including for a shared save
- **THEN** the setup shows no warning about what the old capture could read
