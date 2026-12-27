## ADDED Requirements

### Requirement: The person chooses a saved version only when there is a choice

When more than one saved version can go into a folder, or one saved version into more than one, the row of these settings SHALL ask one plain question for each, with the versions as answers. Settings in the folder of their own version SHALL be asked about only for a folder that gets nothing. The GUI SHALL take the choices from `folderChoices[]`, send `restoreTarget` as it is, and compare no versions.

#### Scenario: One folder, two saved versions
- **WHEN** the engine puts one saved version into the folder and offers another one for it
- **THEN** the row asks which saved version comes back, and shows the one that the engine took
- **AND** the run gets no `--restore-target` as long as the person leaves it so

#### Scenario: The person chooses the other one
- **WHEN** the person picks the other saved version
- **THEN** the engine looks again with `--restore-target` for exactly that saved set and folder, and the run has the same argument
- **AND** the question keeps its answers, also when the engine offers less with a choice in the run

#### Scenario: No version goes anywhere by itself
- **WHEN** several folders can take one saved version, and the engine takes none
- **THEN** the field is empty, and a line says that the settings stay as they are until the person chooses
- **AND** the person can take a choice back

#### Scenario: Each saved version has its own folder
- **WHEN** every saved version goes into the folder of the same version, and no folder gets nothing
- **THEN** the row asks nothing, also when `folderChoices[]` has more pairs

#### Scenario: Two saved copies of one version
- **WHEN** two saved sets have the same version and the same folder, and the engine reports `target_collision` for both
- **THEN** the row asks which of them comes back
- **AND** neither the row nor the result says that something else in the setup writes to the same place

#### Scenario: What the choice was about is gone
- **WHEN** the engine looks again and no longer knows the saved set or the folder of a choice
- **THEN** the choice no longer counts, and the row asks again

### Requirement: What the GUI says of versions and folders comes from fields

The GUI SHALL say that settings are of another version than their folder, that the installed version has no folder, that a folder got nothing, or that a save has several versions, only when a field of the row says so. It SHALL take none of these facts, and no choice, from the words of `message`, `remediation` or `terminalHint`. A missing field SHALL mean that the GUI says nothing about it.

#### Scenario: Two apps went into newer folders
- **WHEN** the settings of two apps came back, each row has a `folderVersion`, and none has `savedVersions`
- **THEN** the result says that the settings of 2 apps are in a folder of another version and that some options may not carry over
- **AND** no line says that the save has several versions

#### Scenario: Two apps with two different facts
- **WHEN** one app has a `folderVersion` and the other an unfilled folder
- **THEN** each fact has a line of its own, and each line counts only its own apps

#### Scenario: The settings came, and the installed version has no folder
- **WHEN** a row that came has `installedWithoutFolder`
- **THEN** the result names the installed version, and says to start the app once and to set up again

#### Scenario: A folder gets nothing
- **WHEN** a row has `unfilledFolders[]`
- **THEN** the row names the folder before the run, and the result after it, also when the run is complete
- **AND** the row asks which saved version goes there only when a `restoreTarget` says that one can

#### Scenario: The engine words a sentence in another way
- **WHEN** the same fields come with other texts
- **THEN** the screens say the same

#### Scenario: An older engine
- **WHEN** none of the fields is there
- **THEN** the screens say nothing about versions and folders

### Requirement: The result has at most two lines below the apps

Up to two lines about settings, files, Home Manager and notes SHALL each stand for itself. With more, one line SHALL stand for what did not come back and one for the versions. If there is still more, the most important line SHALL stay, first a loss, and one line SHALL stand for all others. Such a line SHALL name the apps or say how many things it is about, and its list SHALL have every fact and reason, with its apps and what the person can do.

#### Scenario: Three facts about versions
- **WHEN** one app has several saved versions, one has its settings in a folder of another version, and one has to be started once
- **THEN** one line says that there is something to know about the settings of 3 apps, and names the app to start
- **AND** the list has each app with its own fact

#### Scenario: Three reasons why settings did not come back
- **WHEN** settings of three apps did not come back, each for a reason of its own
- **THEN** one line says that not everything came back and names the apps, and that the list says why and what to do
- **AND** the list has the sentence of each reason, with what to do

#### Scenario: Something did not come back, and there is more to know
- **WHEN** settings did not come back, others went into a folder of another version, and the files of the setup had no tick
- **THEN** the first line says what did not come back, and the second one how many more things there are to know
- **AND** the list of the second line has each of them, with the count of the settings

### Requirement: What did not come back stands in one place

The result SHALL say what did not come back once, in its first line or in the list behind it, and in no other list. The line SHALL begin with the app and with what the person can do, and the names of files SHALL stand below it in a smaller line. The list of the other settings SHALL name each app with what came back and what was there before, in sentences and without status words. Every file with its status SHALL stand there only when the person asked for details.

#### Scenario: Settings that simply came back
- **WHEN** a run brought back the settings of two apps into the folders of their own versions
- **THEN** the line of the settings names both apps and says that their settings came back
- **AND** its list says it in one line for both
- **AND** the engine's label "Compatible" stands only in the configuration details

#### Scenario: The save lacks a file that nothing needs
- **WHEN** the settings of an app came back, and the save does not have one file that the app can go without
- **THEN** the line of the settings counts the files, and does not say that the settings came back

#### Scenario: One of three files came back
- **WHEN** an app has three files, one came back and two could not be written
- **THEN** the first line says that some settings of the app did not come back and what to do, and a smaller line names the two files
- **AND** the list of the other settings says only that the one file came back

#### Scenario: An older engine gives no set for the files of an app
- **WHEN** two files of an app could not be written, and only the events of the files say so
- **THEN** one line begins with the name of the app, and the smaller line names the two files

#### Scenario: Two parts of the settings of an app ended differently
- **WHEN** one set of an app came back and another set of the same app was rolled back
- **THEN** the list of the other settings says that a part of the settings came back

#### Scenario: Settings that this version cannot put back
- **WHEN** a set was skipped with the reason `settings_strategy_unavailable`
- **THEN** the line says that this version of Endstate cannot put these settings back here, and gives no command

### Requirement: A file of the setup itself gives way to the settings of an app

The GUI SHALL never say that Endstate could not write a file that the engine held back with the reason `target_collision`, and SHALL NOT advise to try again or to use another save. When a warning `restore_entry_beside_module` has its `target`, the result SHALL say that the settings of an app come first, with the sentence of the engine in the list behind that line. The option in `terminalHint` SHALL stand on no screen.

#### Scenario: One file at the place of an app
- **WHEN** the event of a file of the setup itself has the reason `target_collision`, and a warning has its `target`
- **THEN** one line names the file with this reason, its list has the sentence of the engine, and no note repeats it

#### Scenario: Beside a file that could not be written
- **WHEN** one file was held back, and writing another one failed
- **THEN** each has a line with its own reason, and only the one that failed has the advice to set up again

#### Scenario: No app is in the way
- **WHEN** the event has the reason `target_collision`, and no warning has its `target`
- **THEN** the line says that another part of the setup writes to the same place and that Endstate writes neither

#### Scenario: Before the run
- **WHEN** the look before the run has such warnings
- **THEN** the line of the setup's own files names the one that stays out, or says how many do, and why

#### Scenario: The files are ticked after the look
- **WHEN** the person ticks the setup's own files, and the look before had none of them
- **THEN** the engine looks again at once, and the first press on the main button starts the run

### Requirement: Each file of the setup itself counts once
The result SHALL tell two files of the setup itself apart by their places, also when they have one name.

#### Scenario: Two files with one name
- **WHEN** two files of the setup itself with the same name, in different folders, did not come back
- **THEN** the result counts two files, and names each with as much of its folder as tells them apart

### Requirement: What the engine says of a file stands behind the line

When a set of settings did not come back and the engine has a sentence about a file of it, the list behind the line SHALL have that sentence. The line SHALL go by the reason code alone.

#### Scenario: A program has a file open
- **WHEN** the engine took back a set because a program had one of its files open
- **THEN** the line says that not all files could be written and that everything is as before
- **AND** the list behind it says which file is open, and to close it
- **AND** the smaller line below says that the list says why

### Requirement: The heading before a run says ready only when something can start

When nothing is ticked that a run can do, the heading SHALL say what the person has to do, and not that something is ready.

#### Scenario: Only the files of the setup are ticked
- **WHEN** no app and no setting is ticked, and the engine writes the files of the setup only together with one of them
- **THEN** the heading asks the person to choose what to set up
- **AND** the button waits, with the reason beside it

### Requirement: The setup says at most two things about its settings before a run

Beside the switch for the settings, at most two sentences SHALL say what settings wait for. With more, one sentence SHALL count the settings that there is something to know about, and the row of each SHALL say what. A choice between versions that nothing waits for SHALL give way to what does.

#### Scenario: Three things to do
- **WHEN** one app has to be closed, one has to be started once, and one waits for a version
- **THEN** one sentence says that there is something to know about the settings of 3 apps
- **AND** the row of each app says what to do

### Requirement: The result shows what the engine advises for settings that came

When a row with the resolution `direct` or `migrate` came and has a `remediation`, the result SHALL show that sentence as the engine writes it, also when the run is complete. It SHALL stand with the fact about the folder of the same app, when there is one. The GUI SHALL NOT show the advice of a row with `legacy_unverified` or `installedWithoutFolder` after a run.

#### Scenario: The folder is older than the settings, and nobody knows the installed version
- **WHEN** a complete run has a restored row with a `folderVersion` and a `remediation`
- **THEN** the title says that the setup did all that the person asked
- **AND** the line about the folder of another version ends with the sentence of the engine

### Requirement: Settings that have no place yet say what to do

For a known reason the GUI SHALL say in plain words why settings of an app do not come and what the person can do. A command that the engine advises for a terminal SHALL never stand on a screen as advice.

#### Scenario: The app has never been started
- **WHEN** the reason is `first_start_needed`, for a saved version or for the plain files of an app, or the reason of its preferences is `app_migration_pending`
- **THEN** the row and the result say that its settings can come back only after a start of the app, to start it once and to set up again
- **AND** neither says that the app has no folder yet, unless `installedWithoutFolder` says so

#### Scenario: The settings wait for the first start of their app
- **WHEN** a person ticked settings with the reason `first_start_needed` or `app_migration_pending`, also when the engine lists each plain file of them
- **THEN** the line of the settings, the title and the button do not count them with the settings that come along
- **AND** the line or its note says that the settings of this app wait for a start of the app, to start it once and to set up again
- **AND** no warning beside the line says it again

#### Scenario: Files of the setup itself wait for the first start of an app
- **WHEN** a set of plain files has the reason `first_start_needed`, and only the setup names its app
- **THEN** the line of the setup's own files does not count them with those that a run writes, and says that they wait for a start of the app
- **AND** no button offers to write files when all of them wait

#### Scenario: A check after settings stayed out
- **WHEN** settings did not come back in a run, and the check after it finds nothing missing
- **THEN** the title of the check says that everything that was checked is here, and not that everything is here

#### Scenario: Others of the same app come along
- **WHEN** a part of the settings of an app comes in the run, and the rest has the reason `first_start_needed` or `app_migration_pending`, waits for a choice of version, or waits until the app is closed
- **THEN** no count has this app, and the line, the note and the button speak of some settings

#### Scenario: Only folders of other versions are there
- **WHEN** the reason is `first_start_needed`, and `folderChoices[]` has the folder of another version
- **THEN** the row says that the installed version has no folder yet and to start the app once
- **AND** a field offers the other folder, empty, and nothing goes there without the choice of the person

#### Scenario: The settings fit only a folder that they would not go into
- **WHEN** no version of these settings came, and the reason is `only_another_folder_fits`
- **THEN** the row offers the folders of `folderChoices[]`, and the result says why they did not come and to choose a version
- **AND** neither says that the save has several versions unless `savedVersions` has them

#### Scenario: The app is in neither place
- **WHEN** the reason is `app_not_in_setup`
- **THEN** the row and the result say that the setup does not install the app and that it is not on this computer, and what to do

#### Scenario: Another saved version came
- **WHEN** one saved version came back, and another one has the reason `other_version_chosen` or `only_another_folder_fits`
- **THEN** the result says which version came and which one is still in the save, and does not call that a loss

#### Scenario: The saved version with the place is damaged
- **WHEN** a saved version cannot be used, and the save has another one
- **THEN** the result says to set up again and to choose another version

### Requirement: Settings have the name of the engine's catalogue

The name beside the tick of settings SHALL come from the engine's catalogue: `displayName` of the row in `restoreEntries` that has a `module`, or the engine's own list. Without one, as from an older engine, the name SHALL come from the ID. A name out of the setup SHALL never stand there.

#### Scenario: The engine knows the settings
- **WHEN** a row has `module` and `displayName`
- **THEN** the tick, the note and the result have that name

#### Scenario: The engine does not know them
- **WHEN** a row has only `claimedModule`
- **THEN** the settings are called unknown settings, without a tick, and the line says what the setup calls them

### Requirement: Each app stands once in the settings before a run

Before a run the list of settings SHALL name each app once, with its tick and with what the person has to know of it. What the engine says besides, for example that settings change into a newer form, SHALL stand at that row. The line about settings that nobody checked SHALL name no app, and the technical details SHALL stay behind the show-details setting.

#### Scenario: Settings simply come along
- **WHEN** the engine has nothing to add to the settings of an app
- **THEN** its row has the tick and the name, and no other part of the list names the app again
