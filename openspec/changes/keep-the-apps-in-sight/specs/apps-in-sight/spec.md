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
- **AND** in Save they are dim until the engine names them, and none goes before the look has ended
- **AND** those that the answer does not have go together, once

#### Scenario: Many names at one time
- **WHEN** the engine names many apps at one time
- **THEN** they become bright one after the other, and the last one at most one second later

#### Scenario: Manage has a program that the answer does not have
- **WHEN** `scan` has answered, and it does not have a program that an `installed-app` event named
- **THEN** the program stays on the board, after the apps, and in the list under "Also on this computer"
- **AND** the number of apps on this computer counts it, so that the title and the list have the same number
- **AND** its card says "Not checked", and no sentence says that everything is up to date

#### Scenario: An app without an icon in the answer
- **WHEN** a row of the answer has no icon, and the event of its program or the last look had one
- **THEN** the app keeps that icon

### Requirement: An app keeps its place

An app SHALL keep its tile from the look to the answer, and the tray SHALL NOT change its place when the answer comes. A tile that gets another place or size SHALL move there. An icon that comes after its letters SHALL take their place without a jump. With reduced motion, everything SHALL stand at its place at once.

#### Scenario: The answer comes
- **WHEN** the answer has the apps that the engine named
- **THEN** no tile is made anew, and the icons take the place of the letters

#### Scenario: A new state comes during a move
- **WHEN** a tile moves and gets another place
- **THEN** it goes on from where it is

#### Scenario: The next page has the same apps
- **WHEN** a page with a board gives way to another one
- **THEN** the apps that both have move from their old place to the new one
- **AND** the keyboard focus and the words for a screen reader are those of the new page at once

### Requirement: Saving shows the apps going into the file

While the file is written, the screen SHALL show the apps, the file with its name, and the apps that are in it. It SHALL count them only from what the engine names. The receipt SHALL come after the file is written.

#### Scenario: Something is left out
- **WHEN** the engine writes the save anew
- **THEN** the title says how many of the apps the engine has named

#### Scenario: Everything is saved
- **WHEN** the file of the look is copied
- **THEN** the title has no number that goes up

### Requirement: A saved file shows its apps at once

A saved file SHALL open on the board of its setup with every app that it holds, before the engine has looked at the computer. Each app SHALL be dim until the engine says something about it. No number SHALL say how far the look is, because the engine answers for most apps at its end. When the file cannot be read ahead, the board SHALL show the apps as the engine names them. The board SHALL say from which save it is and of what day.

#### Scenario: The look goes on
- **WHEN** the engine names an app of the save
- **THEN** its tile becomes bright, and no other tile moves

#### Scenario: Settings whose app is not in the save
- **WHEN** a save holds the settings of an app that it does not have
- **THEN** they have a tile from the first moment

#### Scenario: The look ends
- **WHEN** the answer comes
- **THEN** each app moves to its group, and no tile is made anew

### Requirement: A save opens with one look

When the engine reports `features.previewNetworkPaths`, opening a save SHALL ask it once, with `apply --dry-run --show-left-out` without lists and without a restore. The GUI SHALL take the network paths, the hash of the file, and what stays in the save or could not be read from that answer, and every later command SHALL carry the hash. Without that feature the GUI SHALL ask `plan` first, as before. A look with settings SHALL start only after the person chose them.

#### Scenario: The engine says everything in one look
- **WHEN** a person opens a save
- **THEN** the engine gets one command, and the screen has everything that `plan` would say

#### Scenario: The answer does not say which file it is about
- **WHEN** the answer has no hash of the file
- **THEN** the screen says that it cannot read the answer, and offers no run

### Requirement: Nobody waits for a look that they left

A person who leaves a look SHALL be able to open another save at once. The board of that save SHALL show its apps, and SHALL say that Endstate still ends the last look. Its own look SHALL start only when the one before has ended, and SHALL NOT start when the person left it too. The board SHALL show nothing that the engine says about another save.

#### Scenario: The person goes back early and opens the next save
- **WHEN** the engine still looks for the first save, and the person opens the second
- **THEN** the second save shows its apps, dim, and no second command runs
- **AND** the look for it starts when the first has ended

### Requirement: Only a complete look replaces the known apps

Save and Manage SHALL keep the apps of a look for the next one only when every place with apps was read. After any other look, the apps that were kept before SHALL stay.

#### Scenario: A package manager did not answer
- **WHEN** a look ends without the answer of one package manager
- **THEN** the next look begins with the apps of the last complete one

### Requirement: A run keeps the board

While a run installs apps, the board SHALL keep its size and every app its tile. An app that the run installs SHALL wait dim, stand out while it is at work, and be marked when it is done. One card SHALL name the app at work and what happens to it. Every state and number SHALL come from the events of the run.

#### Scenario: A run begins
- **WHEN** the person starts the setup
- **THEN** the apps stay where they are, and those of the run become dim until the engine has them

#### Scenario: An app comes in place of another one
- **WHEN** the run starts with an app that comes in place of one of the save
- **THEN** its tile changes to its own icon with the first movement of the run, where Endstate knows that icon, and else keeps the one of the saved app
- **AND** it has the same icon in the result and in the undo

#### Scenario: The settings are turned on
- **WHEN** the line of the settings gets longer because the person turned them on
- **THEN** the frame of the apps keeps its size, and the page scrolls when it is longer than the window

#### Scenario: How far the run is
- **WHEN** the engine says that an app of the run is done
- **THEN** one line for the whole run moves on by that app, and it moves at no other time

#### Scenario: Two apps, one after the other
- **WHEN** the engine is between two apps
- **THEN** the card keeps the last one with how it ended, and no empty card shows

### Requirement: The apps of Manage move once

Manage SHALL show the apps by name until the first package manager has answered. The apps with an update SHALL then go to the front, once. From then on no app SHALL move until the person opens the screen again: a later answer gives an app its mark where it stands. The tray SHALL keep its size while buttons and numbers below it come and go.

#### Scenario: A second package manager answers

- **GIVEN** a person who points at an app while one package manager still looks
- **WHEN** it answers with an update of another app
- **THEN** that app gets its mark, and every app stays where it is

#### Scenario: Updates run

- **WHEN** the person starts the updates and they end
- **THEN** each app stands where it stood before, from the first one to the last

### Requirement: Parts of the system stand after the apps

An entry that is no app of a person, but a part of the system or of other programs, SHALL stand after every app, and in the list in a group of its own where each says its state. It SHALL be saved and installed like an app, and every number SHALL count it as before. The GUI SHALL treat as such a part what the engine says is a tool, a library, a runtime or a driver, and by itself only what it can tell for certain.

#### Scenario: A Windows update
- **WHEN** a save holds a package whose whole name is the number of a Windows update
- **THEN** it stands after the apps, under "Tools, parts and drivers"

#### Scenario: A graphics driver
- **WHEN** the engine says that an entry is a tool
- **THEN** it stands after the apps, under "Tools, parts and drivers"
