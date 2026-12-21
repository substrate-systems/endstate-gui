## ADDED Requirements

### Requirement: A bad bundle gets one plain line

An import of a bundle that cannot be read, holds an unsafe file or has no setup SHALL show one plain sentence that says what to do. It SHALL NOT show an archive error, an entry name or a file name of the bundle's format. The detail SHALL go to the log.

#### Scenario: Damaged bundle
- **WHEN** a person imports a file that is not a readable archive
- **THEN** the import shows one line that the bundle can't be read
- **AND** nothing is imported

### Requirement: A storage folder that cannot be made says so

The storage field SHALL say that a folder could not be created when creating it fails, and SHALL NOT say that the folder does not exist. It SHALL refuse a folder that takes no files through a real write, not a list of paths.

#### Scenario: Folder under a read-only tree
- **WHEN** a person enters a folder that the system refuses to create
- **THEN** the field says the folder can't be created there

#### Scenario: Existing folder that takes no files
- **WHEN** a person enters a folder that exists but cannot be written to
- **THEN** the field refuses it and nothing is saved

### Requirement: The field shows the folder as entered

The storage field SHALL keep the folder text exactly as entered or chosen and SHALL NOT split, trim or rewrite it. A comma is part of a folder name.

#### Scenario: Comma in the folder
- **WHEN** a person enters `/a, /b`
- **THEN** the host checks that whole text as one folder
- **AND** the field shows `/a, /b` after saving
