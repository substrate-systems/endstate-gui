## ADDED Requirements

### Requirement: Each way in leads to one question for the password

The GUI SHALL open the same page for a file with a password from the list of saves, from "Open another file", from a drop and from a double-click. In the list, such a file SHALL show that it is locked and the date of the file, and SHALL NOT show a number of apps. When the engine cannot open it, the GUI SHALL say that Endstate is too old and lead to the update, and SHALL NOT say that the file is damaged.

#### Scenario: A locked save in the list
- **WHEN** the list has a file with a password
- **THEN** its row says "Locked" and the date of the file, without a number of apps
- **AND** a press on it opens the question and starts no look

#### Scenario: A second file while the first one opens
- **WHEN** a person brings in another file with a password while the first one still opens
- **THEN** the page asks for the password of the newer file and opens it at once
- **AND** the first one does not show, and its readable copy is removed

#### Scenario: The engine is too old to open it
- **WHEN** a person opens a file with a password and the engine has no `unlock`
- **THEN** the GUI says that this Endstate is too old to open it, with a way to the update

### Requirement: The page says the true reason

The GUI SHALL take the reason from the code and the `reason` of the engine and not from its words. It SHALL call a file damaged only when the engine says so, and SHALL NOT then blame the password. An error without a known reason SHALL be shown as another reason.

#### Scenario: The password is wrong
- **WHEN** the engine says that the password does not open the save
- **THEN** the field has the focus with its text selected, and a line says that the password does not open the save

#### Scenario: The password is right and the file is damaged
- **WHEN** the engine gives the reason `damaged`
- **THEN** the page says that the file is damaged or incomplete, and offers another file

#### Scenario: The engine gave no answer
- **WHEN** the engine ends without an answer
- **THEN** the page says that it stopped and that too little memory is often the reason, and the password stays in the field

#### Scenario: An unfinished copy is left
- **WHEN** the save did not open and a readable part of it could not be removed
- **THEN** the page names each place, with a way to show the file

### Requirement: The password is forgotten when the person leaves

The GUI SHALL hold the password only in the memory of the page that asks for it, and SHALL drop it when the person leaves that page or says that they forgot it.

#### Scenario: The person goes back
- **WHEN** a person types a password and leaves the page
- **THEN** the field is empty when the page opens again

### Requirement: A readable copy is named until it is gone

Each result of a setup from a file with a password SHALL name the readable copy, also when the setup stopped, and the settings SHALL name it until it is removed. The GUI SHALL NOT name it while a setup runs. The GUI SHALL remove only folders that it made itself. When the person goes to the first screen before a setup began, the GUI SHALL remove the copy without a message.

#### Scenario: The person removes the copy
- **WHEN** a person presses "Remove the copy"
- **THEN** the folder is gone, the row says "Removed", and the setup stays in the history

#### Scenario: The copy cannot be removed
- **WHEN** the folder stays
- **THEN** the row says that the person has to delete it, with a way to show it

#### Scenario: A later save can need the copy
- **WHEN** the setup had settings of Home Manager, or nobody saw how it ended, on Linux or macOS
- **THEN** the GUI asks before it removes the copy

#### Scenario: A setup that was cut off
- **WHEN** a person opens the save of a setup again whose end nobody saw
- **THEN** the GUI uses the copy without a password while it is there
- **AND** it asks for the password when the copy is gone
