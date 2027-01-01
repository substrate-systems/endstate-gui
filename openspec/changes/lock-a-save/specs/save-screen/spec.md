## MODIFIED Requirements

### Requirement: The receipt says what was saved

After a save, the page SHALL show the name and folder of the file, and its numbers of apps and settings. An app whose settings another try can get SHALL have a row with its reason. Any other loss SHALL be there and in the title. The file SHALL say what no save holds and of how many apps the settings stay by a rule, and how it opens: that anyone can read it, or that it needs the password. Omissions, the names of what stays by a rule and the notes SHALL be behind the button "Full list". A login that is or can be in a file without a password SHALL stand open above the file. The receipt SHALL name a thing once and SHALL NOT say that no login is in a file. Only the title "Saved" SHALL have the tick. A locked file SHALL have a lock in its place.

#### Scenario: Settings are missing
- **GIVEN** the engine did not save the settings of an app
- **WHEN** the receipt opens
- **THEN** with the reason `not_readable`, `failed` or not known, the app has a row that says that only the app is saved, with the button "Try again"
- **AND** with another reason the title counts the app, the page lists it with the reason, and there is no tick

#### Scenario: The engine failed at some settings
- **GIVEN** a module has the status `error` without a reason, or `configsCaptureErrors` holds a text
- **WHEN** the receipt opens
- **THEN** the module counts as `failed`, and its app has its row
- **AND** the text of the engine stands only behind "Details"
- **AND** when no row names a loss, the page says that Endstate had a problem with some settings, and there is no tick

#### Scenario: Settings stay on this computer by a rule
- **WHEN** the engine keeps settings back, for example because they belong to an account
- **THEN** the receipt says in the file of how many apps the settings are not in it, and the title stays "Saved"
- **AND** it names them with the reason behind the button "Full list"

#### Scenario: The engine found a login in the saved settings
- **WHEN** the engine says that saved settings have an address with a login, or that it could not check earlier settings for one, or that the save keeps some which can hold one
- **THEN** a file without a password has a box above it with the app and what the person can do, and not behind a button
- **AND** with more than one app the box has the first one and a button for the others
- **AND** a locked file has no such box

#### Scenario: A step after the save fails
- **WHEN** the file is written and a later step of the app fails
- **THEN** the title stays, and the line below it says what failed in place of the folder

#### Scenario: The saved file is the baseline of scheduled checks
- **GIVEN** the scheduled checks are on and compare this computer with a file
- **WHEN** a save with something left out, or one with a password, would go to that file
- **THEN** nothing is written, and the screen asks for another name

#### Scenario: The scheduled checks are off
- **WHEN** a save with something left out, or one with a password, takes the place of the last save of everything while the scheduled checks are off
- **THEN** the file is written
- **AND** nothing compares this computer with that file any more, and the checks can be turned on again after a save of everything

### Requirement: Notes of the engine are on the screen

A note SHALL stand for each warning of the engine and for each warning of a Windows or desktop module, before the save and on the receipt, unless the screen says the same at an app or at settings. A note SHALL NOT name an option of the command line.

#### Scenario: The engine warns about the capture
- **WHEN** the answer holds a warning, for example that a version was not recorded
- **THEN** the screen counts the notes beside the numbers and opens them on request
- **AND** the receipt opens them with the button "Full list", except a note about a login in a file without a password, which stands open
