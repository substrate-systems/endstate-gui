## ADDED Requirements

### Requirement: Reports lists each saved run once

The Reports page SHALL show one row for each saved run. A row SHALL offer the actions that its run supports, and the page SHALL NOT repeat the run in a second list.

#### Scenario: Two saved runs
- **WHEN** the runs folder holds two saved runs
- **THEN** Reports shows two rows
- **AND** no second list repeats them

#### Scenario: No engine
- **WHEN** the app has no engine to read the runs folder
- **THEN** Reports does not read the folder and shows no rows
