## MODIFIED Requirements

### Requirement: Profile contents show Windows settings separately

**About this save** SHALL name settings that belong to no app in a group of their own beside "Settings of apps", with the number of its rows. The line that says what the save holds SHALL count them apart from the apps with settings. These rows SHALL NOT say anything about an app, and they SHALL NOT be counted as settings whose app is not known.

#### Scenario: Profile with Windows settings
- **WHEN** the inspection lists the settings of 41 apps and 7 rows whose modules are of the `windows-settings` tier
- **THEN** the line of what the save holds has "the settings of 41 apps" and "7 Windows settings"
- **AND** the groups are "Settings of apps", with 41 rows, and "Windows settings", with 7 rows
- **AND** no row under "Windows settings" says that its app is not known
