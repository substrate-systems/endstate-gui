## ADDED Requirements

### Requirement: Updates are offered only for a build that can take them

The app SHALL check for, offer or attempt an update only when the runtime's bundle type says the build can take one. A deb or an AppImage SHALL be offered "Install and restart". An rpm SHALL be offered only the release page until it is signed and proven to update itself, because Fedora's RPM refuses an unsigned rpm. One gate SHALL serve the launch check, the manual check and the Settings card. A build that cannot take an update SHALL show "Updates are not available for this build." in Settings.

#### Scenario: An installed Linux deb or AppImage offers the check and the in-place update

- **WHEN** Settings opens in an app that the runtime reports as a deb or an AppImage
- **THEN** "Check for updates" SHALL be enabled
- **AND** an update that the check finds SHALL be offered with "Install and restart"

#### Scenario: An installed Linux rpm offers the release page, never the in-place update

- **WHEN** an app that the runtime reports as an rpm finds an update
- **THEN** the prompt SHALL offer "Download", which opens the release page in the system browser
- **AND** the app SHALL NOT download or install the update itself

#### Scenario: A Linux build with no bundle type offers no update

- **WHEN** the app starts on Linux in a build for which the runtime reports no bundle type
- **THEN** the launch check SHALL NOT ask the updater for an update
- **AND** Settings SHALL NOT show "Check for updates"
- **AND** Settings SHALL show the line "Updates are not available for this build." in its place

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

- **WHEN** the download succeeds and the install step fails, for example because an AppImage's file or folder is not writable or a refused password prompt stops a deb install
- **THEN** the progress toast SHALL be dismissed
- **AND** one plain error line SHALL be shown, with a "Download" action that opens the release page in the system browser
- **AND** the app SHALL NOT retry the install
- **AND** the app SHALL continue running on the currently installed version
