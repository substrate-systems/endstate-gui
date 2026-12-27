## MODIFIED Requirements

### Requirement: Warning presentation preserves engine content and cardinality

The GUI SHALL render every warning in array order, also identical ones and those with a `code` that it does not know, each in its words for the `code`. The details SHALL have the sentence of the engine without an option for a terminal, the `code`, and the exact `driver` and `ref` when present. The warning region SHALL have an accessible name and contain a semantic list without an assertive `alert` role.

#### Scenario: Ordered duplicate warnings
- **GIVEN** a final envelope contains three warnings in which the first and third are identical
- **WHEN** the result surface renders them
- **THEN** all three warnings appear in their original order
- **AND** neither identical warning is removed

#### Scenario: Module id in a warning message
- **WHEN** a warning is about the module of an action that carries a display name
- **THEN** its line shows that display name, and no id

#### Scenario: Unknown warning code
- **WHEN** a warning has a code the GUI does not recognize
- **THEN** its line is the sentence of the engine, without IDs, foreign paths and options
- **AND** its details have the code

#### Scenario: Optional package context
- **WHEN** a warning includes `driver` or `ref`
- **THEN** the GUI displays the exact supplied metadata without deriving substitute labels or package identity

#### Scenario: Advisory accessibility semantics
- **WHEN** one or more command warnings are displayed
- **THEN** assistive technology can identify a named warning region and its semantic list
- **AND** the region and entries do not use an assertive `alert` role
