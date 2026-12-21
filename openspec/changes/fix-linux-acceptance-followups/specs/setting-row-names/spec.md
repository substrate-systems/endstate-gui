## ADDED Requirements

### Requirement: Setting rows name the app

A setting row and a settings toggle SHALL name the app that owns the setting by the display name that the run carries for that app. The row SHALL show an id only when the run names no app.

#### Scenario: Preview and applied result
- **WHEN** a run lists a setting for an app with a display name
- **THEN** the row and the toggle show that name
- **AND** no `apps.<id>` text is shown

#### Scenario: Verify result
- **WHEN** a verify row names only a module id
- **THEN** the row shows the name of the app that owns that module in the run
