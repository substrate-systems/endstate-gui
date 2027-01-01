## MODIFIED Requirements

### Requirement: An online save can be deleted where it is listed

"About" in the row of an online save SHALL say when it was saved and where it is, and SHALL offer "Delete it". The GUI SHALL ask before it deletes. It SHALL NOT offer this while a setup works. While an online save still comes to this computer, no page SHALL delete it, a version of it, or the account. The question SHALL say that all online versions go. It SHALL say that the file on this computer stays only when the GUI knows which file belongs to the save and that file is there, and SHALL say nothing of one otherwise. From the yes until the list is read again, the row SHALL say "Deleting", and the save SHALL NOT open.

#### Scenario: The person deletes an online save

- **WHEN** the person presses "Delete it" on the card of an online save
- **THEN** a question names the save and says that all its online versions go and that the person cannot get them back, and its first button is "Keep it"
- **AND** only "Delete it" in that question deletes the save, with its online versions, and the list is read again

#### Scenario: A file of the save is on this computer

- **WHEN** the question is about an online save whose file on this computer the GUI knows, and the file is there
- **THEN** the question also says "Its file on this computer stays"
- **AND** without such a file it says nothing of this computer, because a person can have moved one

#### Scenario: The save still comes to this computer

- **GIVEN** a person who opened an online save and went back before it was here
- **WHEN** the person opens "About" of a save in that time
- **THEN** there is no "Delete it", and another page that can delete it says that it still comes to this computer
- **AND** it can be deleted again as soon as the download has ended, also when it broke off

#### Scenario: The account goes while a save comes

- **WHEN** a person deletes the account while an online save still comes to this computer
- **THEN** the account stays, and a message says that an online save still comes and to delete the account after that

#### Scenario: The service takes its time

- **WHEN** the person said yes and the service has not answered yet
- **THEN** the row of the save says "Deleting", and the card of the save does not offer "Delete it" again

#### Scenario: The service refuses

- **WHEN** the online save cannot be deleted
- **THEN** a message names the save and says why, and the list is read again
