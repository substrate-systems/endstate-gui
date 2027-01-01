## MODIFIED Requirements

### Requirement: Saving shows the apps going into the file

While the file is written, the screen SHALL show the apps, the file with its name, and the apps that are in it. The apps SHALL go into the file as the engine names them. The title SHALL say what goes into the file, and no number that goes up, because the engine gives no number of it. The receipt SHALL come after the file is written.

#### Scenario: Something is left out
- **WHEN** the engine writes the save anew
- **THEN** the title says what goes into the file, without what was left out
- **AND** each app goes into the file when the engine names it

#### Scenario: Everything is saved
- **WHEN** the file of the look is copied
- **THEN** the title has no number that goes up
