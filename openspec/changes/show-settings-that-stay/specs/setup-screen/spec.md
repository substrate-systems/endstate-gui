## ADDED Requirements

### Requirement: Every program whose settings do not come is named

The setup SHALL have a list “What stays in the save” before a run and after it. When `capabilities` names `extract-settings` with `--dry-run`, the list SHALL hold each program of the answer whose settings do not come to this computer, once and with the reason. An installed app whose settings could not be written is named with the settings that failed, and not here. An engine without the command SHALL have the items of `staying[]` after a run instead.

#### Scenario: A program that exists only on the old system

- **WHEN** the save has settings of a program without a counterpart here
- **THEN** the list names the program before the setup and after it

#### Scenario: A program that could not be installed

- **WHEN** the installation of an app failed, or the person has to get it alone and it is not here
- **THEN** the GUI names its settings in `--also`, and the list and the folder have them

#### Scenario: A setup of one app

- **WHEN** the person installs one app from a save with settings of other programs that do not come
- **THEN** the result still names those programs, and the title of the result speaks only of this run

#### Scenario: The settings are switched off

- **WHEN** a run brought no settings because they were switched off
- **THEN** the result points to that switch, and the list does not have settings that the switch brings back

### Requirement: What the person said no to is not in the list or the folder

The list, its count and the folder SHALL NOT have settings that would come without the choice of the person, or that the setup can bring. No screen SHALL say of these, because of this answer, that they came. When the engine would put settings that the person left out into the folder, the GUI SHALL NOT name them and SHALL offer no folder.

#### Scenario: An app that the person left out

- **WHEN** the answer names the settings of an app with only the reason `excluded_by_profile`
- **THEN** the list and its count do not have the app, and the list has no button for a folder

#### Scenario: A Windows app whose Linux counterpart the person said no to

- **WHEN** the answer names the settings of the app in `programs[]` with a reason besides `excluded_by_profile`
- **THEN** the list, its count and the folder have them, and the list shows only the other reason

#### Scenario: Settings that the person switched off for this run

- **WHEN** the answer names settings only in `restorable[]`, and the person switched them off
- **THEN** they are not in the list, and no sentence says that they came

### Requirement: The list, its count and the folder agree

The GUI SHALL take the list, its count and the content of the folder from one dry run with the same `--also` as the later write. The line SHALL have no number before the answer, and the number SHALL stay the same when the person opens the list, writes the folder or closes the list. The page and “Install” SHALL NOT wait for this dry run.

#### Scenario: The answer is not there yet

- **WHEN** the dry run still runs, or fails
- **THEN** the line says that some settings stay in the save, without a number

#### Scenario: The computer could not be checked

- **WHEN** the answer has the warning `computer_not_checked`
- **THEN** the list says that Endstate could not check which programs are here, and that more settings can stay in the save
- **AND** when the list is empty, the line says that Endstate could not check whether settings stay

### Requirement: Settings that stay are in sight

The line about these settings SHALL stand on the page before a run and after it, and never behind a count of other things to know. After a run it SHALL say to keep the save, for every reason for which settings stay.

#### Scenario: A result with much to say

- **WHEN** the result has more lines than a person reads at once, and settings stay in the save
- **THEN** the line about them stands on the page with “Keep this save”

### Requirement: The question before deleting a save speaks of its only copy

The question before a save is deleted SHALL say that the save can be the only copy of settings that are not on this computer. This holds for a save file, also one with a password, for an older save that lies unpacked in a folder, and for an online save whose file is not on this computer. The question SHALL have no number and SHALL NOT run the engine. A plain list of apps SHALL NOT have the sentence.

#### Scenario: A save file

- **WHEN** the person wants to delete a save file, with or without a password
- **THEN** the question says that it cannot be got back, and that it can be the only copy of settings that are not on this computer

#### Scenario: A save that lies unpacked in a folder

- **WHEN** the person wants to delete a setup whose file is `manifest.jsonc` in a folder of its own, which goes with its settings
- **THEN** the question says that it can be the only copy of settings that are not on this computer

#### Scenario: An online save with its file here

- **WHEN** the person wants to delete an online save, and its file is on this computer
- **THEN** the question says that the file stays, and nothing of an only copy

### Requirement: The settings that stay can go into an ordinary folder

When `capabilities` names the command, the list SHALL have one button that writes the settings into a new folder in the home folder. After the write the dialog SHALL say where the folder is, and that deleting it takes everything back.

#### Scenario: The folder is written

- **WHEN** the command succeeds with a folder
- **THEN** the folder opens, and the dialog says where it is and how to take it back

#### Scenario: The command fails

- **WHEN** the command fails
- **THEN** the dialog says why in one sentence, and the person can try again

#### Scenario: Nothing can be written

- **WHEN** the dry run names no file to write, and settings stay
- **THEN** the dialog says so and offers no folder

#### Scenario: An engine without the command

- **WHEN** `capabilities` does not name the command
- **THEN** the list has no button, and the line has no number

### Requirement: The person agrees before settings are written without a password

The GUI SHALL write nothing before the person agrees. It SHALL first say that the files open without a password and can hold private data, that a guide, `READ ME.txt`, says where each file was, and that the person should read the files before they give them to another person or an online assistant. It SHALL say for each program whether a login was found, whether its files can hold one, or that Endstate knows of none, and SHALL NOT call any of them safe.

#### Scenario: A save with a password

- **WHEN** the person presses the button for a save that was opened with a password
- **THEN** the question says that the save has a password and these files will not
- **AND** the folder is not inside the folder of the opened save, which Endstate empties

### Requirement: Settings have the name that the engine gives

The lists of a setup SHALL use `displayName` of an item when the engine sends it, and a name made from the module ID only without it.

#### Scenario: A module whose ID is not its name

- **WHEN** settings of the module `apps.example-7z` stay, and the engine calls it “Example-7z File Manager”
- **THEN** the list says “Example-7z File Manager”
