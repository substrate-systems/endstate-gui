## ADDED Requirements

### Requirement: Settings that stay in the save are named with their reason

Before a run, the GUI SHALL name each app and each entry of the setup in `staying[]` of the plan, with the sentence of the engine. Settings of which nothing can come SHALL have no box, and no run SHALL be asked for them. Settings of which a part stays SHALL keep their box and say so. When the answer has `staying[]`, the GUI SHALL NOT look for modules in a sentence.

#### Scenario: Nothing of an app's settings comes
- **WHEN** a save from Windows is opened on Linux and `staying[]` has all settings of an app
- **THEN** the list of the settings has the app with the reason and without a box
- **AND** no count of what can come along includes it

#### Scenario: A part of an app's settings comes
- **WHEN** `staying[]` has a file of an app, and another file of it can come
- **THEN** the app keeps its box, and its row says that a part stays and why

#### Scenario: An entry of the setup itself stays
- **WHEN** an item of `staying[]` names no module
- **THEN** a line of its own says that a part of the setup stays, and its list has the place in the save and the reason

### Requirement: A run says what stayed in the save

After a run, the GUI SHALL name in one line what `staying[]` of the answer has of the settings that the run was about. It SHALL call the run done in part because of `staying[]` only when a reason leaves something to do.

#### Scenario: A new save would bring more
- **WHEN** a run is done in part and a file stays with the reason `save_again`
- **THEN** the screen says that not all of it is done, and the list has the sentence of the engine

#### Scenario: The run was about other settings
- **WHEN** an item belongs to an app whose settings the person left out
- **THEN** the screen after the run does not name it
