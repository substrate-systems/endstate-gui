## ADDED Requirements

### Requirement: Endstate asks before it closes during a run

While a run changes the apps or the settings of this computer, closing the window SHALL ask first. The question SHALL say that an app or a setting can stay half done, and the usual choice SHALL be to stay. A preview or a save SHALL NOT ask. When the run ends, the question SHALL go away and the app SHALL stay.

#### Scenario: The person closes the window during a setup

- **GIVEN** a setup that installs apps
- **WHEN** the person closes the window
- **THEN** a dialog says "Endstate is still at work", with "Keep it open" as the usual choice and "Close anyway"
- **AND** the window stays until the person presses "Close anyway"

### Requirement: Endstate restarts for its own update only when no work runs

While a save, a setup, an undo or an update of apps runs, the app SHALL NOT install its own new version or restart. It SHALL wait for the end of the work without a question, and SHALL say so. After the press on "Restart to update", every screen SHALL say how far the new version is and whether it failed, in a line that covers no control.

#### Scenario: An update of Endstate during a save

- **GIVEN** a save that is being written
- **WHEN** the person pressed "Restart to update" and the new version is downloaded
- **THEN** the line says that Endstate restarts when its work is done
- **AND** Endstate installs the new version and restarts only after the save is written

#### Scenario: The person is on another screen

- **GIVEN** the person pressed "Restart to update" and opened Set up
- **WHEN** the download fails
- **THEN** a line at the foot of Set up says so, with the button "Try again"
