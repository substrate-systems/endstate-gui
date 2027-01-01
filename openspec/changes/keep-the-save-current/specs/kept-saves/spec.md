## ADDED Requirements

### Requirement: The parts follow the engine

"Save them", "Keep them all", "Undo" and "History" SHALL show only when the engine reports `commands.saves`. The panel "Daily check" SHALL show when `commands.schedule.flags` has `--save-changes`, with the switch "Keep it up to date". With an older engine that can set up a daily run here, it SHALL have the switch "Check once a day" in its place. Before the first save, the switch SHALL be disabled, and the panel SHALL have the button "Save this computer first".

#### Scenario: An older engine

- **GIVEN** an engine without `commands.saves`
- **WHEN** a person opens Manage
- **THEN** the screen says how many changes there are, and nothing about whether they are in the save

#### Scenario: An engine that only compares

- **GIVEN** an engine with `schedule` and without `--save-changes`
- **WHEN** a person opens "Daily check"
- **THEN** the panel has the switch "Check once a day"

### Requirement: The screen says where the changes are

The line below the title SHALL say whether the save has the changes. A change SHALL count as saved when its row in `scan` has `inNewestSave` `true`, or when the automatic save of the same look took this version in. It SHALL count as missing when `inNewestSave` is `false`, or when the engine names a reason why it waits. A row without `inNewestSave` SHALL count as neither, and no sentence SHALL say more. A gone app SHALL NOT count as saved or as missing in the save.

#### Scenario: Nothing is saved yet

- **GIVEN** two new apps and the switch off
- **WHEN** the look ends
- **THEN** the line says "2 changes since 4 May are not in your save yet", with the button "Save them"

#### Scenario: Endstate saved by itself

- **GIVEN** two new apps that the automatic save has
- **WHEN** the look ends
- **THEN** the line says "2 changes since 4 May, already in your save", with the button "See them"

#### Scenario: The app moved on

- **GIVEN** an app that the save has with version 2.0 and the computer with 2.1
- **WHEN** the look ends
- **THEN** the change counts as not in the save yet

#### Scenario: The engine is not certain

- **GIVEN** two changes without `inNewestSave`
- **WHEN** the look ends
- **THEN** the line says "2 changes since 4 May", with the button "Save them", and no card says what the save has

### Requirement: The screen says when the file of the person is older

The engine keeps its saves on this computer alone. When the newest save is newer than the last save with a file of the person in `places[]`, the panel of the daily check and the history SHALL say in one sentence that only this computer has what changed since that file, with the day of the file, and SHALL have one button that begins a save to a file. They SHALL NOT say it when there was no such file, or when that file is as new as the newest save or newer.

#### Scenario: A later save

- **GIVEN** a file from 4 May, and a later save that only the engine has
- **WHEN** the person opens "Daily check"
- **THEN** the panel says "Only this computer has what changed since your file from 4 May.", with the button "Save this computer"

#### Scenario: The history no longer has the file

- **GIVEN** so many saves after the file that the history begins later
- **WHEN** the person opens "Daily check"
- **THEN** the line ends with "since your last file."

#### Scenario: The file is as new

- **GIVEN** a newest save that the person made to a file
- **WHEN** the person opens "Daily check"
- **THEN** no line speaks of the file

### Requirement: A person saves the changes with one press

"Save them" SHALL run `saves refresh --by-hand`. The result SHALL say how many changes were saved, with "Undo" only when the new save has `canUndo`. When the save has all changes already, the group of the changes SHALL have the button "Keep them all", and the result SHALL say "Kept". A failure SHALL say why, and SHALL leave the button there.

#### Scenario: Save and take back

- **GIVEN** seven changes that are not in the save
- **WHEN** the person presses "Save them"
- **THEN** the line says "Saved 7 changes", with the button "Undo"
- **WHEN** the person presses "Undo"
- **THEN** the seven changes are not in the save again

#### Scenario: Another run of an installer

- **WHEN** the engine answers `INSTALLER_RUNNING`
- **THEN** the screen names the app and the time, and saves nothing

### Requirement: The apps stay while the engine saves

While the engine changes the save, and until the look after it has an answer, the screen SHALL keep the names and the icons of the apps. It SHALL NOT show a change, a version or a number of the look before.

#### Scenario: During the save

- **WHEN** the engine works on "Save them"
- **THEN** the title says "Saving your changes", and the apps have no marks

### Requirement: One switch decides about the automatic save

The panel "Daily check", the settings and the receipt of a save SHALL have the same switch, "Keep it up to date". The state SHALL come from `schedule status`. An unknown state SHALL disable the switch and SHALL NOT show as off without a word. The receipt SHALL then have no switch. The panel SHALL say when the daily run is not set up, with the remedy of the engine, and when it runs once a week.

#### Scenario: Turn it on

- **WHEN** a person turns the switch on
- **THEN** the app runs `schedule set --save-changes on` and shows the state that the engine then reports

#### Scenario: An AppImage

- **GIVEN** an AppImage, which cannot have a daily run
- **WHEN** a person opens the panel
- **THEN** it says that Endstate saves only when this screen opens

#### Scenario: No save to add to

- **GIVEN** a computer whose save was made with an older Endstate
- **WHEN** a person opens the panel
- **THEN** the switch is disabled, and a button leads to a new save

### Requirement: The switch says what it keeps up to date

The engine adds only to its own copy on this computer, and no file of the person changes. The line below the switch SHALL say that it is the copy on this computer. On the receipt it SHALL say that the file stays as it is. In the panel and the settings it SHALL say that settings are saved only when the person saves. It SHALL say "Once a day" only when the daily run is there or the switch can set it up. On Windows the panel SHALL say that new apps are added when Manage opens.

#### Scenario: Below a file

- **GIVEN** a save that the person just made to a file
- **WHEN** the receipt shows the switch
- **THEN** its line says "Once a day, in the copy on this computer. This file stays as it is"

#### Scenario: On Windows

- **WHEN** a person opens the panel on Windows
- **THEN** the line ends with "New apps are added when you open this screen"

#### Scenario: No daily run

- **GIVEN** an AppImage, or a daily run that belongs to another account
- **WHEN** the switch shows
- **THEN** its line does not say "Once a day"

### Requirement: A failed automatic save is told

A failed automatic save SHALL show on Manage when it happened there, and on the start screen when the daily run could not save.

#### Scenario: The daily run could not write

- **GIVEN** a `lastRun.save` with the status `failed`
- **WHEN** the start screen shows
- **THEN** it says that the daily check could not save what changed, and leads to Manage

### Requirement: The history shows each save

"History" SHALL show the saves of `saves list`, the newest first, with what kind of save it was, when it was made and what it changed. It SHALL mark the save that is current and each one that was undone. A save by hand SHALL show what it could not read. The view SHALL say how many apps a save has only when the engine reports it.

#### Scenario: No save yet

- **GIVEN** an empty history
- **WHEN** a person opens it
- **THEN** the view says "Nothing is here yet"

#### Scenario: The list cannot be read

- **WHEN** `saves list` fails
- **THEN** the view says that the history can't be read and why, with a button that reads it again, and never that it is empty

### Requirement: The history shows each setup

"History" SHALL show the setups that Endstate ran among the saves, by their time, from the files that it wrote after each run. A look SHALL NOT be a setup. Each setup SHALL say when it ran, what it installed and which settings came, and what of it was undone since. When only the saves or only the setups can be read, the view SHALL show those and say what is missing.

#### Scenario: A setup and a save

- **GIVEN** a setup, and a save that is older
- **WHEN** a person opens the history
- **THEN** the setup stands before the save, with each app that it installed
- **AND** each app has the short name that the setup showed, and its icon where Endstate has seen one

#### Scenario: The file of an older Endstate

- **GIVEN** a run whose file has only the number of its apps
- **WHEN** a person opens the history
- **THEN** the setup shows that number, and no list of apps

#### Scenario: An error stopped a setup

- **GIVEN** a setup that an error stopped after it installed an app
- **WHEN** a person opens the history, also after a new start of Endstate
- **THEN** the setup stands there with that app and can go back
- **AND** its line says "not finished"

#### Scenario: The computer went off during a setup

- **GIVEN** a setup that installed an app, and the computer or Endstate stopped before its end
- **WHEN** a person starts Endstate again
- **THEN** the start page says that the setup did not finish, and leads to the history
- **AND** the history shows the setup with each app whose installation the engine had reported, and it can go back
- **AND** it names no settings of that setup, because nobody saw whether they stayed
- **AND** the line of the start page is gone once the person followed it, the setup went back or a later setup ran

#### Scenario: An undo that brought back a part

- **GIVEN** the page of an undo said "Partly undone" or "Nothing was undone"
- **WHEN** a person opens the history
- **THEN** the line of the setup says the same

#### Scenario: Only the settings went back

- **GIVEN** an undo on Windows, which leaves the apps
- **WHEN** a person opens the history
- **THEN** the setup says "settings undone", and only the settings that went back are struck

#### Scenario: Another try that changed nothing

- **GIVEN** a setup, and a later try of it that installed nothing and brought no settings
- **WHEN** a person opens the history
- **THEN** the history opens on the setup that changed something, with its button to undo
- **AND** the later try stands in the list with "nothing new"

### Requirement: The history leads to the undo of one setup

The newest setup that can still go back SHALL have the button "Undo". On Windows the button SHALL be "Undo the settings", and only when settings came. It SHALL open the page that says what goes back, and SHALL change nothing itself. The end of that undo, "Cancel" and Back SHALL lead to the history again. While Endstate changes the computer, the button SHALL NOT work, and the view SHALL say why.

#### Scenario: Undo a setup from the history

- **GIVEN** a setup of this computer
- **WHEN** the person presses "Undo", confirms it and presses "Done"
- **THEN** the history shows the setup as undone

#### Scenario: An older setup

- **GIVEN** two setups that can go back
- **WHEN** the person opens the older one
- **THEN** it has no button, and says that the setups after it go back first

### Requirement: The newest change can be undone

An entry SHALL have the button "Undo" only when it has `canUndo`. The view SHALL send the `id` that the person saw. When the engine answers that there is a newer save, the view SHALL read the list again and SHALL undo nothing. Next to the button, the view SHALL say that only the save changes, because an app that was updated keeps its new version.

#### Scenario: Undo an automatic save

- **WHEN** a person presses "Undo" on the newest entry
- **THEN** the entry shows as undone, and the save before it is the current one

### Requirement: Going back shows first what changes

An entry SHALL have the button "Go back to this save" only when it has `canGoBack`. The press SHALL run the dry run and show the apps that leave the save, the ones that come back, the ones with another version, and the settings that become others. Only a second press SHALL go back. The view SHALL say that nothing on the computer changes.

#### Scenario: Go back

- **GIVEN** a save by hand of 1 May and two later changes
- **WHEN** a person presses "Go back to this save" and confirms
- **THEN** the save of 1 May is the current one, and the later saves show as undone

#### Scenario: Think again

- **WHEN** the person presses "Cancel"
- **THEN** nothing changes, and the focus is on "Go back to this save" again

### Requirement: A save by hand is noted

After a save by hand, and only when the file is at its place, the app SHALL run `saves keep --from <file>` with an engine that has this option. It SHALL NOT run it for a transfer or another save that is not the whole computer. The person SHALL NOT wait for it.

#### Scenario: The next look

- **WHEN** a person saves the computer to a file and opens Manage
- **THEN** the changes count from this save

#### Scenario: The file was not written

- **WHEN** the file cannot be copied to its place
- **THEN** the app does not run `saves keep`

### Requirement: The note never puts the file in doubt

When `saves keep` fails, the app SHALL say that the file is saved and that Endstate could not note it, and SHALL NOT say that the save failed. When the engine refuses the file itself with `MANIFEST_VALIDATION_ERROR`, the app SHALL say that this save can't be used for "Manage this computer", with the reason of the engine, and SHALL go on showing the saves that the engine lists. When the engine says that a later save stays the newest one, the app SHALL say that Manage goes on with that one.

#### Scenario: The engine cannot write

- **WHEN** the file is written and `saves keep` fails
- **THEN** the screen says "File saved", and one line says that Endstate could not note it for "Manage this computer"

#### Scenario: The engine refuses the file
- **WHEN** the file is written and `saves keep` answers `MANIFEST_VALIDATION_ERROR`
- **THEN** one line says that this save can't be used for "Manage this computer", with the reason
- **AND** Manage still has the earlier save
