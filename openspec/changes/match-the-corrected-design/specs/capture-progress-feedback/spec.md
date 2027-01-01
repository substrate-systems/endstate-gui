## MODIFIED Requirements

### Requirement: Capture feedback is visible immediately

The Save flow SHALL show an active, indeterminate capture treatment from the moment the user starts capture until the engine returns a terminal result.

#### Scenario: Capture starts before any streamed item

- **WHEN** the look for the apps starts and no item or progress event has arrived
- **THEN** the Save flow displays “Starting…” with an indeterminate activity treatment
- **AND** it does not render a blank or apparently frozen capture state

#### Scenario: The save is packed

- **WHEN** the user presses "Save" and no event has arrived
- **THEN** the title says "Packing" with what goes into the file, and the line below it says "Your apps and their settings go into one file"
- **AND** the page does not say “Starting…”

#### Scenario: Older engine emits no progress events

- **WHEN** capture is running against an engine that emits phase and item events but no progress events
- **THEN** the immediate fallback feedback remains visible until terminal success or failure
- **AND** final state still comes from the engine result envelope

### Requirement: Capture stage copy reflects engine progress

The GUI SHALL derive the active capture stage only from supported engine `progress` events and SHALL translate stage keys into user-facing copy. It SHALL show this copy while it looks for the apps. While the file is packed, the page SHALL say what goes into the file, and no stage.

#### Scenario: Inventory stage arrives

- **WHEN** during the look the GUI receives a capture progress event with stage `inventory`
- **THEN** it displays “Checking installed apps…”

#### Scenario: Settings stage arrives

- **WHEN** during the look the GUI receives a capture progress event with stage `settings`
- **THEN** it displays “Collecting settings…”

#### Scenario: Packaging stage arrives

- **WHEN** during the look the GUI receives a capture progress event with stage `packaging`
- **THEN** it displays “Packing your save…”

#### Scenario: A stage arrives while the file is packed

- **WHEN** a stage arrives after the user pressed "Save"
- **THEN** the line still says "Your apps and their settings go into one file", and the name of the file stands on the page
- **AND** only a wait for the package manager or for another run of Endstate takes the place of this line

#### Scenario: Item event arrives within a stage

- **WHEN** an app item event arrives after a supported progress stage
- **THEN** the item is added to live activity
- **AND** the active stage copy is not replaced by a generic scanning message

#### Scenario: Unknown progress stage arrives

- **WHEN** the GUI receives a capture progress event with an unrecognized future stage
- **THEN** it ignores that stage safely
- **AND** it preserves the last recognized stage or the fallback state

### Requirement: Long-running capture is explained without fake precision

After eight seconds of the look for the apps the Save flow SHALL display the elapsed time with a reassurance. While the file is packed it SHALL display neither. It SHALL do all this without calculating or displaying a completion percentage.

#### Scenario: Capture is still running at eight seconds

- **WHEN** the look has been running for at least eight seconds without a terminal result
- **THEN** the GUI displays “Still looking. With many apps this takes longer.”
- **AND** it continues to show indeterminate progress with elapsed time

#### Scenario: Capture finishes

- **WHEN** capture succeeds, fails, is reset, or the progress component unmounts
- **THEN** its elapsed-time interval is cleared
- **AND** no stale capture timer updates occur

#### Scenario: Accessible stage updates

- **WHEN** the active stage changes during the look
- **THEN** the stage copy is announced through a polite live region, also while the name of the last app stands in its place on the screen
- **AND** the elapsed timer is not announced every second
