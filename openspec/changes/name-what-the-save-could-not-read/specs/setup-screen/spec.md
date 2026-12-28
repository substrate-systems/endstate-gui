## ADDED Requirements

### Requirement: The setup says what the save could not read

When the engine gives an app, settings or a source in `unread`, the setup screen SHALL say in one line that something can be missing from the save. It SHALL do so before the setup and in the result, where the line can stand in the list of more things to know. The line SHALL open a list that begins with what the person can do while the old computer is there. It SHALL NOT change what the screen says about the outcome of the setup.

#### Scenario: An app could not be read

- **WHEN** the answer has an app in `unread.apps`
- **THEN** the list names the app and where it is from, and says that it is not in the save

#### Scenario: Settings could not be read

- **WHEN** the answer has settings in `unread.settings`
- **THEN** the list names their app and says that Endstate could not read all of them, so some can be missing

#### Scenario: No list of settings

- **WHEN** `unread.settings` has the module `*`
- **THEN** the list says that Endstate had no list of settings to look for

#### Scenario: A place with apps could not be read

- **WHEN** the answer has one or two sources in `unread.sources`
- **THEN** the line and the list name them and say that apps from them can be missing

#### Scenario: Only entries without a known app

- **WHEN** `unread` has nothing but `unmatchedUninstallEntries`
- **THEN** the screen has no such line

#### Scenario: A save has a source that Endstate does not know

- **WHEN** the name of a source is more than one word that Endstate does not know
- **THEN** the screen shows it in quotation marks, so that it does not read as words of Endstate
