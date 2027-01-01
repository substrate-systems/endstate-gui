## MODIFIED Requirements

### Requirement: The start screen reports the daily check and the uploads

The start screen SHALL say below the doors, each in a line of its own, when the daily check did not finish, how many changes it found, and when a saved version was not uploaded. Each of these lines SHALL come from `schedule status` only. Two other lines do not: one about a setup whose end nobody saw, which comes from the records of the runs, and one about a recovery key that is still in a file, which comes from the capture cache folder. While a check runs, the results of the run before it SHALL NOT show. No line SHALL say that all is well.

The line about changes SHALL lead to Manage. Without that door it SHALL lead to a new save.

#### Scenario: A check that did not finish

- **GIVEN** a last run with an error
- **WHEN** the start screen shows
- **THEN** a line says that the daily check did not finish

#### Scenario: The check found changes

- **GIVEN** a last run that found three changes
- **WHEN** the start screen shows
- **THEN** a line says "The daily check found 3 changes", and its button opens Manage

#### Scenario: The check found changes, and the engine cannot scan

- **GIVEN** a last run that found changes, and an engine without `scan`
- **WHEN** the person presses the button of the line
- **THEN** the flow to save this computer opens

#### Scenario: An upload waits for sign-in

- **GIVEN** a last run that found changes, and an upload with the outcome `auth_required`
- **WHEN** the start screen shows
- **THEN** a line says that the person must sign in to upload, and leads to the place for it
- **AND** the line about the changes shows too

#### Scenario: Both at once

- **GIVEN** a last run with an error, and an earlier upload that waits for sign-in
- **WHEN** the start screen shows
- **THEN** it has a line for the check and a line for the upload

#### Scenario: The daily check is off

- **GIVEN** a daily check that is off, with the result of an old run
- **WHEN** the start screen shows
- **THEN** it has no line about the check or an upload

#### Scenario: A recovery key is still in a file

- **GIVEN** a daily check that is off, and a file in the capture cache folder that can hold a recovery key
- **WHEN** the start screen shows
- **THEN** it has a line about that key, with "See it"
