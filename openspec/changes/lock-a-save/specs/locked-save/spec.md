## ADDED Requirements

### Requirement: The app offers a password only with an engine that has one

The GUI SHALL offer a password on a save only when `capabilities` names both `lock` and `unlock`. The GUI SHALL NOT write a save without a password when the person asked for one.

#### Scenario: The engine is too old
- **WHEN** a person brings in a file with a password and the engine lacks `lock` or `unlock`
- **THEN** the GUI says that Endstate needs an update
- **AND** the GUI copies and writes nothing

### Requirement: A file with a password is known by its first line

The GUI SHALL know a file with a password by its first line, whatever the name of the file is. This SHALL hold for the file dialog, a drop, a double-click and the list of saves. The GUI SHALL NOT add such a file to the folder of the saves by itself.

#### Scenario: The file has another name
- **WHEN** a person drops a file whose first line is `age-encryption.org/v1` and whose name ends in another way than a save
- **THEN** the GUI treats it as a save with a password

#### Scenario: A file cannot be read
- **WHEN** one of several files cannot be read
- **THEN** the GUI still handles the other files

### Requirement: No readable save stands at the chosen place

For a save with a password, the GUI SHALL capture into its own cache and SHALL let the engine write the locked file to the chosen place. The GUI SHALL NOT copy, move or write the ordinary save there, also not after a failure. The locked file SHALL NOT become the save that the daily save compares with. The engine SHALL get the ordinary capture to keep.

#### Scenario: The lock fails
- **WHEN** `lock` fails, for example because the disk is full
- **THEN** the GUI writes nothing to the chosen place
- **AND** the GUI says what went wrong

#### Scenario: A save without a password
- **WHEN** a person saves without a password
- **THEN** the save goes the way that it went before this change

### Requirement: The readable copy of an opened save does not stay unnoticed

The GUI SHALL open a file with a password into a folder of its own in the local data of the app, and never in a folder that roams or synchronises. The GUI SHALL remove that folder when the person leaves the save, and SHALL try again at the next start. Before the first run that changes the computer, the GUI SHALL mark the folder, and SHALL NOT start the run when that fails. A marked folder SHALL stay until the person removes it. The GUI SHALL be able to say where each such folder is.

#### Scenario: No setup began
- **WHEN** a person opens a save, looks at it and goes back
- **THEN** the folder is gone

#### Scenario: A setup began
- **WHEN** a setup from an opened save began
- **THEN** the folder stays after the person leaves the save and after the next start

#### Scenario: A folder cannot be removed
- **WHEN** a folder cannot be removed at the start of the app
- **THEN** the GUI names it and still removes the others

### Requirement: The password stays in memory

The GUI SHALL give a password to the engine on standard input only. The GUI SHALL NOT write it to a log, an error, a store, an argument or a history.

#### Scenario: The engine fails
- **WHEN** `lock` or `unlock` fails
- **THEN** what the GUI shows and logs does not hold the password
