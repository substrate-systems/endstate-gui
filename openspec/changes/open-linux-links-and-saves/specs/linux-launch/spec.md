## ADDED Requirements

### Requirement: Linux opens links and saves after installation

The Linux packages SHALL declare a handler for Endstate links and saves that works before the app has run.

#### Scenario: First click after installation

- **WHEN** a person opens an Endstate link or save
- **THEN** the installed app receives the link or file path as one argument

#### Scenario: The app is open

- **WHEN** a person opens a link or a save whose name has spaces or accented letters
- **THEN** the running window receives the whole link or path

#### Scenario: The save lies on another computer

- **WHEN** a file manager hands over a save by an address that the app cannot open
- **THEN** the app names the save and says to copy it to this computer first

### Requirement: Only an AppImage makes its own link handler

An app that was installed from a package SHALL leave link handling to the desktop entry of the package. Earlier versions made a link handler in the files of the person for every build, and that one comes first. So an installed app SHALL keep such a handler pointing to itself. An AppImage SHALL make a link handler in the files of the person at each start, so that it also names the right place after a move.

#### Scenario: Installed from a package

- **WHEN** the app of a deb or rpm starts
- **THEN** it makes no link handler in the files of the person

#### Scenario: An earlier version made a handler

- **WHEN** the app of a deb or rpm starts and finds the handler of an earlier version
- **THEN** that handler opens the installed app

#### Scenario: The AppImage of another program starts the installed app

- **WHEN** the app of a deb or rpm inherits the environment of that AppImage
- **THEN** no link handler names the other program

#### Scenario: Started as an AppImage

- **WHEN** an AppImage starts
- **THEN** the links open that AppImage
