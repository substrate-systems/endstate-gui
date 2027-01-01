## MODIFIED Requirements

### Requirement: The result says what a person needs to move separately

After every real setup of more than one app, wherever its save came from, the result SHALL say below its buttons that a save has no documents, photos, mail, browser bookmarks, browser passwords and app licences, and that the person copies them before they erase the old computer. The words of the way back stand above the buttons. No fade or button SHALL cover a part of either.

#### Scenario: A save from another computer

- **WHEN** a real setup of two apps used a save that another computer made
- **THEN** the result shows the reminder

#### Scenario: A try or a single app

- **WHEN** a result is from a try or covers only one app
- **THEN** the result leaves out the personal data reminder

#### Scenario: The settings switch was available and stayed off

- **WHEN** a setup or a try ran with the switch of the settings off, and the preview offered it
- **THEN** the page does not mention the settings, because the person did not ask for them
- **AND** after a real setup, one of the notes about this setup says that the settings stayed off and how to bring them

## ADDED Requirements

### Requirement: An online save can be deleted where it is listed

"About" in the row of an online save SHALL say when it was saved and where it is, and SHALL offer "Delete it". The GUI SHALL ask before it deletes. It SHALL NOT offer this while a setup works. While an online save still comes to this computer, no page SHALL delete it or a version of it.

#### Scenario: The person deletes an online save

- **WHEN** the person presses "Delete it" on the card of an online save
- **THEN** a question names the save and says that the person cannot get it back, and its first button is "Keep it"
- **AND** only "Delete it" in that question deletes the save, with its online versions, and the list is read again

#### Scenario: The save still comes to this computer

- **GIVEN** a person who opened an online save and went back before it was here
- **WHEN** the person opens "About" of a save in that time
- **THEN** there is no "Delete it", and another page that can delete it says that it still comes to this computer
- **AND** it can be deleted again as soon as the download has ended, also when it broke off

#### Scenario: The service refuses

- **WHEN** the online save cannot be deleted
- **THEN** a message names the save and says why, and the list is read again
