## ADDED Requirements

### Requirement: A person can leave out files that a save only keeps

For an app in the save whose settings have `keptOnly`, the card of the app SHALL show the engine's message with a switch. The switch SHALL be on at the start of each save. While it is off, the card SHALL say that this save will not have the files, and that a daily upload, when it is on, makes its own save, which can still have them.

#### Scenario: The switch is off

- **WHEN** a person turns the switch off and saves
- **THEN** the app passes the module to `--without-kept` and keeps its other settings in the save
- **AND** the receipt says that these files were left out, names no loss for them, and counts the save as the whole computer

#### Scenario: The files are in the save

- **WHEN** a person saves with the switch on
- **THEN** the receipt does not name these files among what is not in the file

#### Scenario: Another file is missing too

- **WHEN** the switch is off and the new save has fewer files of that app than the look before it, in the engine's own count
- **THEN** the receipt names the loss

#### Scenario: The next save

- **WHEN** a person turned the switch off for one save, and a new look starts after that save is written
- **THEN** the switch is on
- **AND** another copy of the same save, without a new look, keeps the choice

#### Scenario: The settings are left out

- **WHEN** the person leaves out the app or its settings
- **THEN** the card has no switch for these files
