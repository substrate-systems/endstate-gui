## ADDED Requirements

### Requirement: A look begins with what Endstate knows

While the engine looks at the computer, the screen SHALL show the apps of the last complete look, dim, and SHALL say when Endstate found them. An app SHALL become bright when the engine names it. The screen SHALL NOT count an app that the engine has not named in this look, and SHALL NOT offer to open or to leave out an app before the answer.

#### Scenario: A second look
- **GIVEN** Endstate found some apps before
- **WHEN** a look begins
- **THEN** these apps stand on the board, dim, with the time of that look
- **AND** each app that the engine names becomes bright, and the number goes up

#### Scenario: The first look
- **WHEN** Endstate knows no apps and the engine has named none
- **THEN** the screen says what the engine does, and shows no empty frame

#### Scenario: Programs of the uninstall list
- **WHEN** the engine sends `installed-app` events
- **THEN** their names and icons show without a number
- **AND** the first `item` event or the answer ends those that the engine does not name

### Requirement: An app keeps its place

An app SHALL keep its tile from the look to the answer, and the tray SHALL NOT change its place when the answer comes. A tile that gets another place or size SHALL move there. An icon that comes after its letters SHALL take their place without a jump. With reduced motion, everything SHALL stand at its place at once.

#### Scenario: The answer comes
- **WHEN** the answer has the apps that the engine named
- **THEN** no tile is made anew, and the icons take the place of the letters

### Requirement: Saving shows the apps going into the file

While the file is written, the screen SHALL show the apps, the file with its name, and the apps that are in it. It SHALL count them only from what the engine names. The receipt SHALL come after the file is written.

#### Scenario: Something is left out
- **WHEN** the engine writes the save anew
- **THEN** the title says how many of the apps the engine has named

#### Scenario: Everything is saved
- **WHEN** the file of the look is copied
- **THEN** the title has no number that goes up
