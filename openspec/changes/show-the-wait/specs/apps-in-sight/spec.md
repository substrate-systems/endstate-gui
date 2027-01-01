## MODIFIED Requirements

### Requirement: A look begins with what Endstate knows

While the engine looks at the computer, the screen SHALL show the apps of the last complete look, bright and in their places, and SHALL say from when they are. Without an earlier look it SHALL show the box for the apps, and the names of the installed programs in it as soon as the engine sends them. The screen SHALL NOT count or mark an app before the engine reads the settings, and SHALL NOT offer to open or to leave out an app before the answer. No app SHALL have a mark that says that the look is at it.

#### Scenario: A second look
- **GIVEN** Endstate found some apps before
- **WHEN** a look begins
- **THEN** these apps stand on the board, bright, and the line below the title says "You see your apps from 15:04"
- **AND** no app moves or gets a mark when the engine names it, and new ones come with the answer

#### Scenario: The first look
- **WHEN** Endstate knows no apps and the engine has named none
- **THEN** the screen shows the empty box for the apps and what the engine does

#### Scenario: Programs of the uninstall list
- **WHEN** the engine sends `installed-app` events without icons, and then the same names with them
- **THEN** all names stand there together, bright, with letters, and without a number
- **AND** each icon takes the place of its letters, and no app moves
- **AND** a name that comes later stands behind the others

#### Scenario: The engine reads the settings
- **WHEN** the stage `settings` begins after the engine named 64 apps
- **THEN** the screen says "64 found"

#### Scenario: Manage has a program that the answer does not have
- **WHEN** `scan` has answered, and it does not have a program that an `installed-app` event named
- **THEN** the program stays on the board, after the apps, and in the list under "Also on this computer"
- **AND** the number of apps on this computer counts it, so that the title and the list have the same number
- **AND** its card says "Not checked", and no sentence says that everything is up to date

#### Scenario: An app without an icon in the answer
- **WHEN** a row of the answer has no icon, and the event of its program or the last look had one
- **THEN** the app keeps that icon

#### Scenario: Less motion
- **WHEN** the computer asks for reduced motion
- **THEN** names and icons are there at once, and the time still runs

### Requirement: A saved file shows its apps at once

A saved file SHALL open on the board of its setup with every app that it holds, before the engine has looked at the computer. Each app SHALL be dim until the engine says something about it. No number SHALL say how far the look is, because the engine answers for most apps at its end. When the file cannot be read ahead, the board SHALL show the apps as the engine names them. The board SHALL say from which save it is and of what day.

#### Scenario: The look goes on
- **WHEN** the engine names an app of the save
- **THEN** its tile becomes bright, and no other tile moves

#### Scenario: Settings whose app is not in the save
- **WHEN** a save holds the settings of an app that it does not have
- **THEN** they have a tile from the first moment, after all apps, and no number of apps counts them
- **AND** an event belongs to this tile by the id of the module or of a package, and not by a name

#### Scenario: The look ends
- **WHEN** the answer comes
- **THEN** each app moves to its group, and no tile is made anew
