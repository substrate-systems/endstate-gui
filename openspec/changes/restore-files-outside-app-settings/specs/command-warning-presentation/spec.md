## MODIFIED Requirements

### Requirement: Warning presentation preserves engine content and cardinality

The GUI SHALL render every warning message in array order, including identical warning objects, word for word with the two exceptions in the scenarios below. It SHALL display exact `driver` and `ref` values when present, and SHALL NOT require a recognized `code`. The warning region SHALL have an accessible name and contain a semantic list without an assertive `alert` role.

#### Scenario: Ordered duplicate warnings
- **GIVEN** a final envelope contains three warnings in which the first and third are identical
- **WHEN** the result surface renders them
- **THEN** all three messages appear in their original order
- **AND** neither identical warning is removed

#### Scenario: Module id in a warning message
- **WHEN** a warning message contains the module id of an action that carries a display name
- **THEN** the message shows that display name in place of the id
- **AND** a module id that no action names stays as the engine wrote it

#### Scenario: Unknown warning code
- **WHEN** a warning has a code the GUI does not recognize
- **THEN** its engine-authored message is still displayed verbatim

#### Scenario: Optional package context
- **WHEN** a warning includes `driver` or `ref`
- **THEN** the GUI displays the exact supplied metadata without deriving substitute labels or package identity

#### Scenario: Advisory accessibility semantics
- **WHEN** one or more command warnings are displayed
- **THEN** assistive technology can identify a named warning region and its semantic list
- **AND** the region and entries do not use an assertive `alert` role

#### Scenario: Files outside app settings stayed out
- **WHEN** a live apply returns `restore_entries_not_selected` without `moduleId`
- **THEN** the message says that some files were not restored because the checkbox was not ticked
- **AND** it keeps its place in the order

#### Scenario: The engine holds back settings of one module
- **WHEN** a warning `restore_entries_not_selected` has a `moduleId`
- **THEN** its message shows as the engine wrote it
