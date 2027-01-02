## ADDED Requirements

### Requirement: Every program whose settings stay in the save is named

The setup SHALL have a list “What stays in the save” before a run and after it. It SHALL hold each program of `staying[]` from the look at the whole save, once. The choices of the person, a run of a part and the switch for the settings SHALL NOT shorten it. When the engine can write the folder below, the list SHALL also have the settings that a run left out although they could come. When it cannot, the list of the settings SHALL name these programs before the run instead.

#### Scenario: A program that exists only on the old system

- **WHEN** the save has settings of a program without a counterpart here
- **THEN** the list names the program before the setup and after it

#### Scenario: A setup of one app

- **WHEN** the person installs one app from a save with settings of other programs that stay
- **THEN** the result still names those programs, and the title of the result speaks only of this run

#### Scenario: The settings are switched off

- **WHEN** a run brought no settings, and the engine can write them into a folder
- **THEN** the result names each app whose settings the person left out, with the way to bring them back

### Requirement: The settings that stay can go into an ordinary folder

When `capabilities` names `extract-settings` with `--dry-run`, the list SHALL have one button that writes the settings into a new folder in the home folder. The GUI SHALL ask with `--dry-run` when the person opens the list, and show what the engine found.

#### Scenario: The folder is written

- **WHEN** the command succeeds with a folder
- **THEN** the folder opens, and the dialog says where it is

#### Scenario: The command fails

- **WHEN** the command fails
- **THEN** the dialog says why in one sentence, and the person can try again

#### Scenario: Nothing can be written

- **WHEN** the dry run names no file to write
- **THEN** the dialog says so and offers no folder

#### Scenario: An engine without the command

- **WHEN** `capabilities` does not name the command
- **THEN** the list has no button

### Requirement: The person agrees before settings are written without a password

The GUI SHALL write nothing before the person agrees. It SHALL first say that the files open without a password and can hold private data. It SHALL say for each program whether a login was found, whether its files can hold one, or that Endstate knows of none, and SHALL NOT call any of them safe.

#### Scenario: A save with a password

- **WHEN** the person presses the button for a save that was opened with a password
- **THEN** the question says that the save has a password and these files will not
- **AND** the folder is not inside the folder of the opened save, which Endstate empties
