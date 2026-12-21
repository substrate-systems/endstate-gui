## ADDED Requirements

### Requirement: Undo changes reaches the newest setup's undo

Undo changes SHALL open the undo preview of the newest setup that is still outstanding when the restore journal has nothing to revert. It SHALL say "Nothing to undo" only when the engine reports no outstanding setup or the preview names nothing to undo.

#### Scenario: Native setup with no restore journal
- **WHEN** a person who set up apps and settings through the native path opens Undo changes
- **THEN** the screen shows the undo preview of that setup
- **AND** the person can confirm it

#### Scenario: Nothing outstanding
- **WHEN** the engine reports no outstanding setup
- **THEN** the screen says "Nothing to undo"

#### Scenario: Preview names nothing
- **WHEN** the newest setup's preview succeeds and names no package or setting
- **THEN** the screen says "Nothing to undo"

### Requirement: The package undo is described in plain words

An undo preview SHALL describe what happens to the packages in plain words and SHALL NOT show an engine generation name.

#### Scenario: Native package undo
- **WHEN** an undo preview carries a native generation target
- **THEN** the card says that packages return to their state before the setup
- **AND** it lists each package it names by the app's name
