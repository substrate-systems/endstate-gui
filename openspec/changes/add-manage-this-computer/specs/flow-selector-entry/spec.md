## REMOVED Requirements

### Requirement: Dual-flow entry screen

**Reason**: The start screen no longer splits into two panels that open in place, and it gets a third door.
**Migration**: "Entry screen with three doors" replaces it.

## ADDED Requirements

### Requirement: Entry screen with three doors

The GUI SHALL open on a start screen with three doors side by side: "Save this computer", "Set up this computer" and "Manage this computer". Each door SHALL be one button with its own colour, and SHALL open its screen. The door "Manage this computer" SHALL be left out when the engine does not report `commands.scan`. While the engine does not answer, no door SHALL be usable, and a line below them SHALL offer to start it again.

#### Scenario: Three doors

- **GIVEN** an engine that reports `commands.scan`
- **WHEN** the start screen shows
- **THEN** it has the doors "Save this computer", "Set up this computer" and "Manage this computer", in this order

#### Scenario: An engine without a scan

- **GIVEN** an engine that does not report `commands.scan`
- **WHEN** the start screen shows
- **THEN** it has the doors for Save and Set up only

#### Scenario: Open Manage

- **WHEN** the person presses "Manage this computer"
- **THEN** the screen "Manage this computer" opens

#### Scenario: Work waits behind a door

- **GIVEN** a scan of the save flow that the person has not finished
- **WHEN** the start screen shows
- **THEN** that door says "Ready to look at"

#### Scenario: A setup that the person left

- **GIVEN** a result of the setup flow with something that waits for a choice
- **WHEN** the start screen shows
- **THEN** a bar below the doors says "Carry on with" and the name of the save, with what is done and what waits
- **AND** a press on it goes back to that setup as it was

#### Scenario: The results of a setup that is over

- **GIVEN** a setup that ran, with nothing that waits for a choice
- **WHEN** the start screen shows
- **THEN** the door of Set up says "Results ready", and there is no bar

#### Scenario: The smallest window

- **GIVEN** a window of 800 by 600, which is the smallest that the app allows
- **WHEN** the start screen shows with two lines below the doors
- **THEN** the doors and the lines are in sight without scrolling

### Requirement: Endstate has the colours of the computer

The GUI SHALL be light when the computer is set to light colours, and dark when it is not. It SHALL change at once when the computer changes, and SHALL have no setting of its own for it. In both, words SHALL have a contrast of at least 4.5 to 1 with what is behind them, or 3 to 1 when they are large.

#### Scenario: The computer changes to light colours

- **GIVEN** a computer with dark colours, and the start screen
- **WHEN** the person sets the computer to light colours
- **THEN** the start screen is light, without a restart of Endstate

### Requirement: The door of Manage shows the updates of the last check

The door "Manage this computer" SHALL show the number of updates that the last check found, and a screen reader SHALL also read the time of that check. The number SHALL be part of the name that a screen reader reads. The GUI SHALL NOT look for updates to show this number. Without a check, or when the last check found none, the door SHALL show no number.

#### Scenario: The last check found updates

- **GIVEN** a last check that found 3 updates
- **WHEN** the start screen shows
- **THEN** the door shows "3", and a screen reader reads "3 apps can be updated"
- **AND** no engine command starts

#### Scenario: No check yet

- **GIVEN** a person who has not opened Manage
- **WHEN** the start screen shows
- **THEN** the door shows no number and no zero

### Requirement: The start screen reports the daily check and the uploads

The start screen SHALL say below the doors, each in a line of its own, when the daily check did not finish, how many changes it found, and when a saved version was not uploaded. Each line SHALL come from `schedule status` only. While a check runs, the results of the run before it SHALL NOT show. No line SHALL say that all is well.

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
- **THEN** it has no line
