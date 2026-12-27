## ADDED Requirements

### Requirement: Linux opens links and saves after installation

The Linux packages SHALL declare a handler for Endstate links and saves that works before the app has run.

#### Scenario: First click after installation

- **WHEN** a person opens an Endstate link or save
- **THEN** the installed app receives the link or file path as one argument

#### Scenario: The app is open

- **WHEN** a person opens a link or a save whose name has spaces or accented letters
- **THEN** the running window receives the whole link or path

### Requirement: Linux prefers an installed link handler

The app SHALL create its own link handler only when there is no working installed handler.

#### Scenario: An installed handler is available

- **WHEN** the app starts and finds a working installed handler
- **THEN** it removes the old handler it created, if present
- **AND** it leaves other entries alone
