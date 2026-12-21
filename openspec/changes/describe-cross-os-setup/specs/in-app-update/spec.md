## ADDED Requirements

### Requirement: Linux updates install only into a package the updater can replace

The Settings page SHALL offer "Check for updates" on Linux only when the runtime reports that the app was installed as a deb, an rpm or an AppImage. The runtime's bundle type SHALL decide this, not the executable's path. A build whose bundle type is unknown SHALL show "Updates for Linux are not published yet." and no check. The check SHALL stay unavailable until the runtime has answered.

#### Scenario: An installed Linux package offers the check

- **WHEN** Settings opens in an app that the runtime reports as a deb, an rpm or an AppImage
- **THEN** "Check for updates" SHALL be enabled

#### Scenario: A Linux build with no bundle type offers no check

- **WHEN** Settings opens on Linux in a build for which the runtime reports no bundle type
- **THEN** "Check for updates" SHALL NOT be shown
- **AND** the line "Updates for Linux are not published yet." SHALL be shown in its place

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

- **WHEN** the download succeeds and the install step fails, for example because an AppImage's file or folder is not writable or a refused password prompt stops a deb or rpm install
- **THEN** the progress toast SHALL be dismissed
- **AND** one plain error line SHALL be shown, with a "Download" action that opens the release page in the system browser
- **AND** the app SHALL NOT retry the install
- **AND** the app SHALL continue running on the currently installed version
