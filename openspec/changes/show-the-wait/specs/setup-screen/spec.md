## MODIFIED Requirements

### Requirement: An online save can be deleted where it is listed

"About" in the row of an online save SHALL say when it was saved and where it is, and SHALL offer "Delete it". The GUI SHALL ask before it deletes. It SHALL NOT offer this while a setup works. From the yes until the list is read again, the row SHALL say "Deleting", and the save SHALL NOT open.

#### Scenario: The person deletes an online save

- **WHEN** the person presses "Delete it" on the card of an online save
- **THEN** a question names the save and says that the person cannot get it back, and its first button is "Keep it"
- **AND** only "Delete it" in that question deletes the save, with its online versions, and the list is read again

#### Scenario: The service takes its time

- **WHEN** the person said yes and the service has not answered yet
- **THEN** the row of the save says "Deleting", and the card of the save does not offer "Delete it" again

#### Scenario: The service refuses

- **WHEN** the online save cannot be deleted
- **THEN** a message names the save and says why, and the list is read again
