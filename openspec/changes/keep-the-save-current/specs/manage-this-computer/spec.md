## ADDED Requirements

### Requirement: The engine names the save to compare with

With an engine that reports `commands.saves`, the look SHALL start with `saves list` and compare with `compareWith.file`. Without a `compareWith`, it SHALL compare with the save that the app knows. It SHALL run `saves refresh` last, after `updates`, and only while the person is on this screen or on the start screen and nothing else needs the engine. The refresh looks at every app once more, so it SHALL NOT stand between a person and what they do.

#### Scenario: The list of saves is damaged

- **WHEN** `saves list` fails
- **THEN** the screen shows the apps without changes, says why the save could not be read, and offers a new save

#### Scenario: The automatic save fails

- **WHEN** `saves refresh` fails
- **THEN** the apps and their updates stay, and the screen says that the changes were not saved and why
