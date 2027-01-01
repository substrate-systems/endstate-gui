## MODIFIED Requirements

### Requirement: Capture progress separates engine truth from presentation

The GUI SHALL use engine progress events as the only authority for the active capture work stage while retaining responsibility for user-facing wording, elapsed-time presentation, and accessibility.

#### Scenario: Engine reports capture stage

- **WHEN** the engine emits a supported capture progress stage
- **THEN** the GUI displays the locally defined copy for that stage during the look for the apps
- **AND** during the look `packaging` keeps the words of the stage before it
- **AND** while the file is packed, it says what goes into the file and names no stage
- **AND** it does not infer a different stage from elapsed time, item count, or unstructured stderr

#### Scenario: GUI explains a slow operation

- **WHEN** a look takes longer than one minute
- **THEN** the GUI says that it still looks, with the time since the start
- **AND** it does not claim that engine work advanced or estimate a completion percentage
