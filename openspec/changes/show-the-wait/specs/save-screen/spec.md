## MODIFIED Requirements

### Requirement: Save looks for the apps when it opens

The Save screen SHALL start one capture when a person opens it, and SHALL start no second one while that capture runs or while its result is on the screen. Leaving the screen during a scan SHALL NOT stop it. "Look again" SHALL start a new one on request.

#### Scenario: The person opens Save
- **WHEN** the person opens Save and no result is held
- **THEN** one capture starts without another press
- **AND** the apps appear in the tray as the engine reports them

#### Scenario: The person leaves and comes back
- **GIVEN** a scan is running
- **WHEN** the person goes back to the start screen and opens Save again
- **THEN** the same scan is shown and no second capture starts

#### Scenario: A number is not known yet
- **WHEN** the scan runs and the engine has named no app yet
- **THEN** the board shows no count, and never 0

#### Scenario: The engine names the apps
- **WHEN** the scan runs and the engine has named 12 apps before the stage `settings`
- **THEN** the board shows no count
- **AND** with the stage `settings` it shows "12 found", also when it shows the apps of the last look
- **AND** a count that only the answer holds, such as the settings, comes with the answer

### Requirement: Every app of the save is on the screen

The screen SHALL show one tile for each app in `appsIncluded`, one after all of them for each group of settings that the engine names no app for, and a count for the packages of each package manager. Two tiles SHALL NOT have the same words: apps with one name also show their package manager, or their package when that manager has both. The heading SHALL give the number of apps that Save would write now, and SHALL NOT count settings without an app. The counts below the tray SHALL filter it, and the search SHALL match names and package names.

#### Scenario: Several hundred apps
- **WHEN** more apps are found than fit
- **THEN** the tray scrolls, and a button "More below" leads on by pointer and by keyboard

#### Scenario: Two packages of one manager have one name
- **WHEN** a package manager has two packages with the same name
- **THEN** each tile, line and list shows the package beside the name

#### Scenario: A search finds only an app further down
- **WHEN** no app that the search or the filter lets through is in sight
- **THEN** the tray moves to the first of them

#### Scenario: No app is found
- **WHEN** the answer holds no app, no settings and no packages
- **THEN** the title says "No apps found", the line below it says what could not be read and that nothing on this computer has changed, and the only button is "Look again"

#### Scenario: Only packages are found
- **WHEN** the answer holds packages and no app
- **THEN** the heading names the packages, and no text says "0 apps"

### Requirement: The engine says whose settings they are

The screen SHALL give settings to an app only when the engine names them for it: in `appsIncluded[].moduleIds`. It SHALL NOT match them itself, also not by a name. An app and its settings SHALL be one tile. All others SHALL have a tile of their own with the name of their program, also when they could not be saved, and never as an app that is missing. That tile SHALL have the icon of the program when Endstate has one, and else its letters, and never the sign of the system settings. Where a line or the receipt names them, they SHALL be "Settings of" and that name. Settings with the reason `required_file_missing` and without an app SHALL NOT show, because that app is not on the computer.

#### Scenario: Settings that the engine names no app for
- **WHEN** a module names no package of an app in the answer
- **THEN** its settings stand after all apps under the name of their program, and a screen reader hears "settings only"
- **AND** their card says "Settings without their app", with one switch and how much there is
- **AND** the last number below the apps is "1 settings only"

#### Scenario: The engine keeps the settings of an app under another name
- **WHEN** `moduleIds` of an app names a module with another name
- **THEN** there is one tile, that of the app, and its card has the switch for them

#### Scenario: Settings have the name of an app that does not own them
- **WHEN** a module has the name of an app on the list, and the engine does not name it for that app
- **THEN** they have a tile of their own, which says "Settings of" and the name

#### Scenario: Only a preference of a module is saved
- **WHEN** `moduleIds` or `modulesWithoutApp` names a module without a row in `configModules`
- **THEN** its settings show under their app or on their own, and can be left out

#### Scenario: Settings of the system could not be read
- **WHEN** a Windows or desktop module has the reason `not_readable`
- **THEN** it counts as something that is missing, and the receipt names it
