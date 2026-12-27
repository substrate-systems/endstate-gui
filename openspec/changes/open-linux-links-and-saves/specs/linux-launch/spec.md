## ADDED Requirements

### Requirement: Linux opens links and saves after installation

The Linux packages SHALL declare a handler for Endstate links and saves that works before the app has run.

#### Scenario: First click after installation

- **WHEN** a person opens an Endstate link or save
- **THEN** the installed app receives the link or file path as one argument

#### Scenario: The app is open

- **WHEN** a person opens a link or a save whose name has spaces or accented letters
- **THEN** the running window receives the whole link or path

### Requirement: Only an AppImage makes its own link handler

An app that was installed from a package SHALL leave link handling to the desktop entry of the package. An AppImage SHALL make a link handler in the files of the person at each start, so that it also names the right place after a move.

#### Scenario: Installed from a package

- **WHEN** the app of a deb or rpm starts
- **THEN** it creates, changes and removes no link handler in the files of the person

#### Scenario: Started as an AppImage

- **WHEN** an AppImage starts
- **THEN** the links open that AppImage
