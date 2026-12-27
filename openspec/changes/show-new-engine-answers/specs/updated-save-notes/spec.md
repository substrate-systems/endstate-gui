## ADDED Requirements

### Requirement: A save says what became of earlier settings

When an answer about a save has a warning about the settings of an earlier save, the receipt SHALL have a note in plain words that says what the save has. When the engine alone knows the cause, the note SHALL be its sentence. A name of an app SHALL come from the answer or from the ID of its settings.

#### Scenario: Settings left the save
- **WHEN** the answer has `earlier_settings_left_out`
- **THEN** the note is the sentence of the engine, which names the files and the cause
- **AND** the title has no tick

#### Scenario: Settings stay that a new save would leave out
- **WHEN** the answer has `earlier_settings_kept`
- **THEN** the note says so, and that a new save of this computer leaves them out

#### Scenario: Nobody checked settings for logins
- **WHEN** the answer has `earlier_settings_unchecked`
- **THEN** the note is the sentence of the engine, and says to look at them before giving the save to anyone

#### Scenario: This computer has none of the settings
- **WHEN** the answer has `earlier_settings_not_found`
- **THEN** the note says that Endstate found no settings of the app on this computer, and that the save keeps the earlier ones
- **AND** the title keeps its tick, because the save lacks nothing

#### Scenario: The save holds a version
- **WHEN** the answer has `pinned_version_kept` or `pinned_version_dropped`
- **THEN** the note is the sentence of the engine, and it does not say that something can be missing

### Requirement: Two names of one app are told as one

With `left_out_joined` the receipt SHALL show the sentence of the engine, which names both, and say how to leave the app out. The option in `terminalHint` SHALL stand on no screen.

#### Scenario: A left-out app is one that the save has
- **WHEN** the answer has `left_out_joined`
- **THEN** the note names both, says that the app stays in the save, and says to save again without it to leave it out

### Requirement: An app that left with another one has that as its reason

With `excluded_same_app_left_out` the receipt SHALL say of the app in `source` and `ref` that it is the same app as one that the person left out. It SHALL say so once, in the list of what is not in the file. With `uncertain_match` it SHALL show the sentence of the engine and, when the warning is about an app that the person left out, how to leave out the other one too. The GUI SHALL NOT compare the names of apps for this.

#### Scenario: One installation has two names
- **WHEN** the person left out one app, and the answer has `excluded_same_app_left_out` for another one
- **THEN** the list of what is not in the file names the other one with that reason, and no note repeats it
- **AND** the receipt does not say that everything is saved

#### Scenario: The save keeps an app that is like the one left out
- **WHEN** the answer has `uncertain_match` for an app that the person left out
- **THEN** a note has the sentence of the engine, which names both, and says to save again without the other one if it is not wanted either

### Requirement: The receipt says that a typed login can be in the save

When the save has files of settings, the receipt SHALL say in one quiet line that a password or key which the person typed into a settings file can be in it, and to keep it private. The line SHALL lead to the engine's list of the apps whose files are saved as they are. It SHALL have no colour of a warning, and it SHALL be absent when the save has no such file.

#### Scenario: Settings of an app are in the save
- **WHEN** the finished save has files of the settings of an app
- **THEN** the receipt has the line, and its link opens the engine's list

#### Scenario: Nothing was saved that a person typed into
- **WHEN** the save has only apps, or only Windows settings
- **THEN** the receipt does not have the line

### Requirement: A save that did not work names what stopped it

When the engine cannot finish its copy of a save, the GUI SHALL say so with the advice of the engine and with the cause in `detail.error`. It SHALL NOT say that the save could not be written, because the engine gives the same code when its own check refuses the new save.

#### Scenario: The check refuses the new save
- **WHEN** the engine answers `MANIFEST_WRITE_FAILED` with a cause in `detail.error`
- **THEN** the screen says that Endstate could not finish its copy of the save, what to do, and this cause

#### Scenario: The save of an update did not work
- **WHEN** an update has `save.reason` `write_failed`, which comes without a cause
- **THEN** the result says that Endstate could not finish its copy of the save, and offers to save the changes
- **AND** when that does not work either, the screen has the cause
