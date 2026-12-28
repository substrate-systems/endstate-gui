## ADDED Requirements

### Requirement: The app names the files of an online save that cannot come

When a pull answers with files that this computer cannot have, the app SHALL name them and SHALL NOT call the restore complete.

#### Scenario: Some files cannot come

- **WHEN** a pull ends and its answer has `leftOut`
- **THEN** the app names the files and says that they are still in the save online
- **AND** the message stays until the person closes it

#### Scenario: A whole restore

- **WHEN** a restore brings every file, from the backup pane or from the restore steps
- **THEN** the save in the list is linked to the one online that it came from
- **AND** the next push makes a new version of that one

#### Scenario: A push after that

- **WHEN** a person pushes a save that came without some of its files
- **THEN** it becomes a save of its own online, and the earlier one keeps its newest version

#### Scenario: None of the files can come

- **WHEN** a pull fails because this computer can have none of the files
- **THEN** the app names them and does not offer to try again
