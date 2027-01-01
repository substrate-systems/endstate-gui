## MODIFIED Requirements

### Requirement: Capture feedback is visible immediately

The Save flow SHALL show that it works from the moment a look starts until the engine returns a terminal result: a ring that turns, the step, and the time since the look began. It SHALL NOT show how far the look is.

#### Scenario: Capture starts before any streamed item

- **WHEN** the look for the apps starts and no item or progress event has arrived
- **THEN** the page says "Looking for your apps" with the seconds since the start and a ring that turns
- **AND** the box for the apps stands there, also while it is empty

#### Scenario: The save is packed

- **WHEN** the user presses "Save" and no event has arrived
- **THEN** the title says "Packing" with what goes into the file, and the line below it says "Your apps and their settings go into one file"
- **AND** the page names no step of a look

#### Scenario: Older engine emits no progress events

- **WHEN** capture is running against an engine that emits phase and item events but no progress events
- **THEN** the page says "Looking for your apps" until terminal success or failure, and counts nothing
- **AND** final state still comes from the engine result envelope

### Requirement: Capture stage copy reflects engine progress

The GUI SHALL derive the active step only from supported engine `progress` events and SHALL translate it into user-facing copy. It SHALL show this copy while it looks for the apps. While the file is packed, the page SHALL say what goes into the file, and no step.

#### Scenario: Inventory stage arrives

- **WHEN** during the look the GUI receives a capture progress event with stage `inventory`
- **THEN** it displays "Looking for your apps"

#### Scenario: Settings stage arrives

- **WHEN** during the look the GUI receives a capture progress event with stage `settings`
- **THEN** it displays "Reading their settings", and the time goes on

#### Scenario: Packaging stage arrives

- **WHEN** during the look the GUI receives a capture progress event with stage `packaging`
- **THEN** the step keeps its words, because the engine only packs its answer

#### Scenario: A stage arrives while the file is packed

- **WHEN** a stage arrives after the user pressed "Save"
- **THEN** the line still says "Your apps and their settings go into one file", and the name of the file stands on the page
- **AND** only a wait for the package manager or for another run of Endstate takes the place of this line

#### Scenario: Item event arrives within a stage

- **WHEN** an app item event arrives before the stage `settings`
- **THEN** the step keeps its words, and no number and no mark shows

#### Scenario: Unknown progress stage arrives

- **WHEN** the GUI receives a capture progress event with an unrecognized future stage
- **THEN** it ignores that stage safely
- **AND** it preserves the last recognized step

### Requirement: Long-running capture is explained without fake precision

The Save flow SHALL display the time since the look began from its first second. After one minute it SHALL say that it still looks, and that the look goes on when the person goes back. While the file is packed it SHALL display neither. It SHALL do all this without calculating or displaying a completion percentage.

#### Scenario: Capture is still running after one minute

- **WHEN** the look has been running for 100 seconds without a terminal result
- **THEN** the page says "Still looking for your apps" or "Still reading their settings", and "1 min 40 s. It goes on when you go back"

#### Scenario: The person goes away and comes back

- **WHEN** a person leaves the page during a look and opens it again
- **THEN** the time is the one since the look began

#### Scenario: Capture finishes

- **WHEN** capture succeeds, fails, is reset, or the page unmounts
- **THEN** its elapsed-time interval is cleared
- **AND** no stale capture timer updates occur

#### Scenario: Accessible stage updates

- **WHEN** the step changes during the look
- **THEN** its words are announced through a polite live region, once
- **AND** the seconds, the icons and the names of the apps are not announced

## ADDED Requirements

### Requirement: A wait for another run looks like a wait

While a look waits for another run of Endstate, the page SHALL say "Waiting for another run of Endstate" and that it goes on by itself, with the time of this wait and the ring. The time of the look SHALL begin when the wait ends.

#### Scenario: Another run has the package managers

- **WHEN** the engine sends the event `waiting` during a look
- **THEN** the page says "Waiting for another run of Endstate", "This screen goes on by itself when it is finished" and "Waiting" with the seconds
- **AND** nothing is counted

#### Scenario: The event names an app

- **WHEN** the event names the app that another run updates
- **THEN** the line below the title names it and says since when

### Requirement: Closing the window during a look asks nothing

A look changes nothing, so the app SHALL close without a question while only a look runs.

#### Scenario: The person closes the window

- **WHEN** a person closes the window while Save or Manage looks for the apps
- **THEN** the app closes, and no question shows
