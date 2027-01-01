## ADDED Requirements

### Requirement: Endstate asks before it closes during a run

While a run changes the apps or the settings of this computer, closing the window SHALL ask first. The question SHALL say that an app or a setting can stay half done, and the usual choice SHALL be to stay. A preview or a save SHALL NOT ask. When the run ends, the question SHALL go away and the app SHALL stay.

#### Scenario: The person closes the window during a setup

- **GIVEN** a setup that installs apps
- **WHEN** the person closes the window
- **THEN** a dialog says "Endstate is still at work", with "Keep it open" as the usual choice and "Close anyway"
- **AND** the window stays until the person presses "Close anyway"

### Requirement: Endstate restarts for its own update only as the answer to a press

The app SHALL install its own new version and restart only after a press on "Restart to update" while no save, setup, undo, update of apps or write to the online backup ran, and none began since. Else it SHALL say that the new version waits. After the work it SHALL offer the button again and SHALL stay until the person presses. On every screen a line that covers no control SHALL say how far the new version is and whether it failed.

#### Scenario: An update of Endstate during a save

- **GIVEN** a save that is being written
- **WHEN** the person pressed "Restart to update" and the new version is downloaded
- **THEN** the line says that the new version is here and waits until the work is done
- **AND** after the save its result stays on the screen, and the line offers "Restart to update"
- **AND** Endstate installs the new version and restarts only after that press

#### Scenario: Work begins after the press

- **GIVEN** the person pressed "Restart to update" while nothing ran
- **WHEN** a setup begins before the restart, whether it then ends well or fails
- **THEN** Endstate does not restart, and offers "Restart to update" again after the setup

#### Scenario: The person is on another screen

- **GIVEN** the person pressed "Restart to update" and opened Set up
- **WHEN** the download fails
- **THEN** a line at the foot of Set up says so, with the button "Try again"
