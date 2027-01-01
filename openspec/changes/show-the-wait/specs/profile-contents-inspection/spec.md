## ADDED Requirements

### Requirement: The card of a save names settings by their app

In the card of a save, the settings of an app that the save has SHALL have one row with the name of that app, as the engine says it in `appId`, also when the engine keeps them in parts or under another name. The GUI SHALL NOT find the owner of settings by a name.

#### Scenario: The engine keeps the settings under other names

- **WHEN** two rows of settings have the `appId` of one app of the save
- **THEN** "Settings of apps" has one row for them, with the name of the app

#### Scenario: The app is not in the save

- **WHEN** settings have the name of an app, and the engine says that their app is not in the save
- **THEN** their row says "Its app is not in this save"
