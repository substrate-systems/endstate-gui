## ADDED Requirements

### Requirement: Updates are offered only for a build that can take them

On Linux, the app SHALL check for or offer an update only when the runtime's bundle type says the build can take one. One gate SHALL serve the launch check, the manual check and the Settings card. A build that cannot take an update SHALL show "Updates are not available for this build."

#### Scenario: A Linux build with no bundle type offers no update

- **WHEN** the app starts on Linux in a build for which the runtime reports no bundle type
- **THEN** the launch check SHALL NOT ask the updater for an update
- **AND** Settings SHALL NOT show "Check for updates"
- **AND** Settings SHALL show the line "Updates are not available for this build." in its place

### Requirement: Only an AppImage in the person's own folder updates itself

On Linux, the app SHALL offer "Install and restart" only for an AppImage whose folder is writable, belongs to the person who runs the app, and is not writable by other accounts. Any other installed build SHALL be offered the release page. The app SHALL never start the system's package installer or ask for the administrator password for an update.

#### Scenario: An AppImage in a folder of the person's own offers the in-place update

- **WHEN** an app that the runtime reports as an AppImage finds an update, and its folder is writable and belongs to the person alone
- **THEN** the prompt SHALL offer "Install and restart"

#### Scenario: An installed Linux deb or rpm offers the release page, never the in-place update

- **WHEN** an app that the runtime reports as a deb or an rpm finds an update
- **THEN** the prompt SHALL offer "Download", which opens the release page in the system browser
- **AND** the app SHALL NOT download or install the update itself
- **AND** "Check for updates" in Settings SHALL stay enabled

#### Scenario: An AppImage that cannot be replaced where it lies offers the release page

- **WHEN** an app that the runtime reports as an AppImage finds an update, and its folder is not writable, belongs to another account, or is writable by other accounts
- **THEN** the prompt SHALL offer "Download", which opens the release page in the system browser
- **AND** the app SHALL NOT download or install the update itself

## MODIFIED Requirements

### Requirement: Install and restart flow

When the user accepts an update, the app SHALL download the signed bundle, verify its signature, install it, and restart in a single user gesture. Progress SHALL be visible throughout. The app SHALL download first and install second, so that a failure to install is told apart from a failure to download.

#### Scenario: Successful install

- **WHEN** the user clicks "Install and restart" on an update prompt
- **THEN** a persistent progress toast SHALL be shown during download
- **AND** the toast SHALL update to show the number of bytes downloaded and, when known, the total bundle size
- **AND** once the download completes and the bundle passes signature verification, the app SHALL be relaunched on the new version
- **AND** the progress toast SHALL be dismissed before the relaunch

#### Scenario: Download or verification failure

- **WHEN** the user clicks "Install and restart" and the download or the signature verification fails
- **THEN** the progress toast SHALL be dismissed
- **AND** an error toast SHALL be shown including a human-readable failure description
- **AND** the app SHALL continue running on the currently installed version

#### Scenario: Install failure

- **WHEN** the download succeeds and the install step fails, for example because the disk is full
- **THEN** the progress toast SHALL be dismissed
- **AND** one plain error line SHALL be shown, with a "Download" action that opens the release page in the system browser
- **AND** the app SHALL NOT retry the install
- **AND** the app SHALL continue running on the currently installed version
