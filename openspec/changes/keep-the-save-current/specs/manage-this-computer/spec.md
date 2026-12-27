## ADDED Requirements

### Requirement: The engine names the save to compare with

With an engine that reports `commands.saves`, the look SHALL start with `saves list` and compare with `compareWith.file`. Without a `compareWith`, it SHALL compare with the save that the app knows. After the scan it SHALL run `saves refresh`, and then `updates`. The apps SHALL show before the refresh ends.

#### Scenario: The list of saves is damaged

- **WHEN** `saves list` fails
- **THEN** the screen shows the apps without changes, says why the save could not be read, and offers a new save

#### Scenario: The automatic save fails

- **WHEN** `saves refresh` fails
- **THEN** the look goes on with `updates`, and the screen says that the changes were not saved and why
