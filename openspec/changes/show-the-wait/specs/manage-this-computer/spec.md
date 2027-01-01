## MODIFIED Requirements

### Requirement: A look belongs to one state of the computer

A set up, an undo or an update that begins SHALL make each earlier look old, also a look that runs at that moment. A save SHALL do that when its file is written, because the look for it changes nothing. The same SHALL hold for another save under the same path. With an old look the screen SHALL look again when it is open. It SHALL show of an old look only the names and icons of its apps, without a state, and its time. "Checked at" and the time on the door SHALL be the time of the older of the two looks.

#### Scenario: A save during a look

- **GIVEN** a person who starts a save while a look runs
- **WHEN** they come back to the screen after the file was written
- **THEN** a new scan starts, and the apps of the old look show without a state, with its time

#### Scenario: The look for updates still runs

- **GIVEN** a person who sets up or undoes something while the look for updates runs
- **WHEN** they come back before it ends
- **THEN** the screen says "Looking at this computer", and no app has a mark or takes a press
- **AND** the door gets no number from the old look

#### Scenario: The scan is old when it ends

- **GIVEN** a person who sets up or undoes something while the scan runs
- **WHEN** the scan ends
- **THEN** the app does not ask for updates, and a new scan starts when the screen is open

#### Scenario: Two looks at different times

- **GIVEN** a scan that began at 10:05 and an answer about updates of 10:07
- **WHEN** the screen says when it checked
- **THEN** it says "Checked at 10:05"

## ADDED Requirements

### Requirement: Manage shows its wait as Save does

While `scan` runs, or while the look waits for another run, the screen SHALL show the same card as Save: the step, the time and a ring that turns. `scan` reports no stages, so the only steps SHALL be "Looking for your apps" and "Waiting". The screen SHALL show no number until the answer.

#### Scenario: The first look

- **WHEN** Manage opens, and Endstate never looked at this computer
- **THEN** the title is "Finding your apps", the line is "Nothing on this computer changes", and the card says "Looking for your apps" with the seconds
- **AND** the names that the engine sends stand there together, without a mark and without a number

#### Scenario: Another run has the package managers

- **WHEN** the engine sends the event `waiting`
- **THEN** the title is "Waiting for another run of Endstate", and the card says "Waiting" with the seconds of this wait
- **AND** no number of an earlier look shows
