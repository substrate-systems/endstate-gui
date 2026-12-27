## ADDED Requirements

### Requirement: The setup screen says what can still be done

The setup screen SHALL show what can run without the one-time setup. The result SHALL say what stayed in the save and give advice that fits what happened to the app.

#### Scenario: An app and its files are left out

- **WHEN** a person goes on without the one-time setup and the run skips an app and its settings files for that reason
- **THEN** the result counts the app among those that still need the one-time setup and says the skipped settings stay in the save
- **AND** the skipped files do not count as a restore failure

#### Scenario: There is no work without the one-time setup

- **WHEN** no other app can be installed and no settings, files or checks can run without the one-time setup
- **THEN** the screen hides “Go on without it” and tells the person how to continue

#### Scenario: The result says what to do about settings that could not come back

- **WHEN** settings need an app that failed to install
- **THEN** the result tells the person to try installing it again
- **AND** when the app is installed and the settings need its first start, the result tells the person to start it once
- **AND** when the app is installed and the run cannot find where the settings go, the result offers to try setup again unless the run says a first start is needed
