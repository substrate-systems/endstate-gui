## ADDED Requirements

### Requirement: The receipt warns when the save could be incomplete

The Save receipt SHALL use the capture answer that wrote the file. Its title SHALL follow the requirement about the title below. Settings that stay by rule, for example because they belong to an account, SHALL be listed and SHALL NOT change the title. It SHALL name each item once. It SHALL say that documents, photos, mail, browser bookmarks, browser passwords and app licences are not in the file.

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

### Requirement: The title of the receipt says how much came

The title SHALL be one of four: “Saved, but not everything” when something that was there is not in the file or a source could not be read, “Saved, but 1 app without settings” with the number when only settings are missing and another try cannot help, “Saved, but not everything is known” when Endstate cannot tell whether a thing is in it, and else “Saved”. An app whose settings can come with another try has a row, and SHALL NOT change the title.

#### Scenario: Settings that another try cannot bring

- **WHEN** the file has every app, and one app came without its settings for a reason that stays
- **THEN** the title says “Saved, but 1 app without settings”

#### Scenario: Settings that another try can bring

- **WHEN** the file has every app, and the settings of one app could not be read just then
- **THEN** the title says “Saved”, and the app has a row with “Try again”

#### Scenario: One app of each kind

- **WHEN** the settings of one app could not be read just then, and those of another are missing for a reason that stays
- **THEN** the title says “Saved, but 1 app without settings”, and only the first app has a row with “Try again”
