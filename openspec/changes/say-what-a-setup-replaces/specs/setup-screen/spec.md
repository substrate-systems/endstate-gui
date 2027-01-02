## ADDED Requirements

### Requirement: The setup says which settings it replaces

When a `restore-item` event of the preview has the status `restored` and `targetExisted`, and its restorer replaces a file, the setup SHALL name before the run the apps with settings here that it replaces, and mark them in the details. The result of the run SHALL mark the apps whose earlier settings were replaced. Neither SHALL say it for a file that already has the saved content.

#### Scenario: One app has its settings here already

- **WHEN** the settings of two apps come along, and a file of one of them is here with other content
- **THEN** the part about the settings says that this app has settings here already, that this setup replaces them, and what Undo brings back
- **AND** the details mark that app

#### Scenario: An engine that does not say it

- **WHEN** the preview has no such event
- **THEN** the setup says nothing about settings that are here already

### Requirement: Lists of settings use the names of the apps

The setup SHALL name settings as the catalogue of the engine does, also those that stay in the save. When the answer to the look does not have a name, the GUI SHALL ask `plan` with `--target` of this system, if `capabilities` names that flag. When that fails, the setup SHALL go on with the names that it has.

#### Scenario: A module whose ID is not its name

- **WHEN** settings of the module `apps.example-7z` stay in the save and the catalogue calls it “Example-7z File Manager”
- **THEN** each list of the setup says “Example-7z File Manager”

#### Scenario: The question fails

- **WHEN** the engine gives no names
- **THEN** the setup goes on, and the lists have names made from the module IDs
