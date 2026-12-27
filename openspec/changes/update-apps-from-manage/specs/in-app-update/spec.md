## ADDED Requirements

### Requirement: Endstate asks before it closes or restarts during a run

While a run changes the apps or the settings of this computer, closing the window and "Install and restart" SHALL ask first. The question SHALL say that an app or a setting can stay half done, and the usual choice SHALL be to stay. A preview or a save SHALL NOT ask. When the run ends, the question SHALL go away and the app SHALL stay.

#### Scenario: The person closes the window during a setup

- **GIVEN** a setup that installs apps
- **WHEN** the person closes the window
- **THEN** a dialog says "Endstate is still at work", with "Keep it open" as the usual choice and "Close anyway"
- **AND** the window stays until the person presses "Close anyway"

#### Scenario: An update of Endstate during a setup

- **GIVEN** a setup that installs apps
- **WHEN** the person presses "Install and restart" and then "Keep it open"
- **THEN** nothing is installed, and a line offers "Install and restart" again without another download
