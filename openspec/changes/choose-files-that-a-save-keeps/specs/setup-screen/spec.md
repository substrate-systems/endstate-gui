## ADDED Requirements

### Requirement: The result names files that a save only keeps

The result of every setup SHALL say what the engine says about settings with the reason `kept_only`, and SHALL NOT count them as work that is left. When nothing else stayed in the save, the line itself SHALL tell the person to keep the save.

#### Scenario: A setup without settings

- **WHEN** a setup ends in which the person did not choose settings, or not those of this app
- **THEN** the result still says that these files are in the save, with the words of the engine

#### Scenario: Only such files stayed

- **WHEN** a setup ends and the only settings that stayed have the reason `kept_only`
- **THEN** the result says why they stayed, and says that the setup is complete

### Requirement: The undo says what goes into its backup

Before an undo replaces files, the app SHALL say that changes made in them after the setup are only in the backup afterwards.

#### Scenario: An app wrote a profile after the setup

- **WHEN** a person opens the undo of a setup that restored files
- **THEN** the app says so before the button for the undo is pressed
