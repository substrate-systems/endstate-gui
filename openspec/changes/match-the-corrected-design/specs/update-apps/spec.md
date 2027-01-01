## MODIFIED Requirements

### Requirement: The run takes only what the person chose

Where the GUI asks first, nothing SHALL be updated before the person presses a button of that page. With nothing to answer, the press that chose the apps SHALL start the run, because it is the command. A preview alone SHALL start nothing. The run SHALL update only apps with the status `to_update`. The file for `--from` SHALL hold the rows of the last answer of `updates` as the engine sent them.

#### Scenario: Some apps stay

- **GIVEN** a question with two apps that will be updated and one that stays
- **WHEN** the person presses "Update 2 apps"
- **THEN** the run gets the rows of the two apps only

#### Scenario: Only the apps that do not ask

- **GIVEN** a question about three apps, and the system can ask about two of them
- **WHEN** the person presses "Only the other one"
- **THEN** the run gets the row of this app only

#### Scenario: Nothing to answer

- **GIVEN** a dry run that will update all of its apps, with one window that asks and no word about an app
- **WHEN** it ends
- **THEN** the run starts without another press
