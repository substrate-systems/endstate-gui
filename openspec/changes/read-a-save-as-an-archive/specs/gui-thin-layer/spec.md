## ADDED Requirements

### Requirement: The GUI gives a save to the engine as its file

The GUI SHALL NOT read the content of a save and SHALL name no archive library among its dependencies. A save here is a file with the ending `.endstate` or `.zip`. The GUI SHALL copy, rename, list and delete such a file, and SHALL give its path to the engine. When `features.profileArchives` is absent or false, the GUI SHALL refuse a save and say that the engine is too old.

#### Scenario: No archive library among the dependencies
- **WHEN** the `Cargo.toml` files and the `package.json` of the app are read
- **THEN** none of them names an archive library

#### Scenario: A save and a file of other bytes get the same file operations
- **WHEN** a save and a file of other bytes with the ending `.endstate` are imported, listed and deleted with an engine that accepts both
- **THEN** the GUI does the same file operations for both

#### Scenario: A save in the list
- **WHEN** the folder of the saves holds a `.endstate` or `.zip` file
- **THEN** the list has a row for it before the engine answers about any save
- **AND** the GUI asks `profile validate` about one file at a time, on a thread that is not the window's
- **AND** it keeps the answer while the path, the size and the time of the file stay the same

#### Scenario: The engine takes long over a save
- **WHEN** the engine has not answered about a listed save
- **THEN** every row is on screen, the ones of plain setups too
- **AND** the start of the app does not wait for that answer

#### Scenario: A new save
- **WHEN** the user saves this computer into the folder of the saves
- **THEN** the list has a row for the new save without a restart of the app

#### Scenario: The engine refuses a save in the list
- **WHEN** `profile validate` answers that a listed save is not valid
- **THEN** the row of the save stays in the list, with the engine's message below its name

#### Scenario: An online-only save
- **WHEN** a listed save is online-only
- **THEN** the GUI does not open it and asks the engine nothing about it
- **AND** the list shows it by its name

#### Scenario: A listed save with an engine that is too old
- **WHEN** `capabilities` has no `features.profileArchives`
- **THEN** the GUI gives no save to the engine
- **AND** the row of a save says that the engine is too old for save files

#### Scenario: Deleting a save
- **WHEN** the user deletes a listed save `NAME.endstate` or `NAME.zip`
- **THEN** that file alone is removed
- **AND** a `NAME.meta.json` beside it stays, because it belongs to `NAME.jsonc`
