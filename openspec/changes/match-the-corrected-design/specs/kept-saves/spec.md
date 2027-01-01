## MODIFIED Requirements

### Requirement: The history shows each save

"History" SHALL show the saves of `saves list`, the newest first, with what kind of save it was, when it was made and what it changed. It SHALL mark the save that is current and each one that was undone. A save by hand SHALL show what it could not read. The view SHALL say how many apps a save has only when the engine reports it.

#### Scenario: No save yet

- **GIVEN** an empty history
- **WHEN** a person opens it
- **THEN** the view says "Nothing has changed yet"

#### Scenario: The list cannot be read

- **WHEN** `saves list` fails
- **THEN** the view says that the history can't be read and why, with a button that reads it again, and never that it is empty

### Requirement: The history shows each setup

"History" SHALL show the setups that Endstate ran among the saves, by their time, from the files that it wrote after each run. A look SHALL NOT be a setup. Each setup SHALL say when it ran, what it installed and which settings came, and what of it was undone since. When only the saves or only the setups can be read, the view SHALL show those and say what is missing.

#### Scenario: A setup and a save

- **GIVEN** a setup, and a save that is older
- **WHEN** a person opens the history
- **THEN** the setup stands before the save, with each app that it installed
- **AND** each app has the short name that the setup showed, and its icon where Endstate has seen one

#### Scenario: The file of an older Endstate

- **GIVEN** a run whose file has only the number of its apps
- **WHEN** a person opens the history
- **THEN** the setup shows that number, and no list of apps

#### Scenario: An error stopped a setup

- **GIVEN** a setup that an error stopped after it installed an app
- **WHEN** a person opens the history, also after a new start of Endstate
- **THEN** the setup stands there with that app and can go back
- **AND** its line says "not finished"

#### Scenario: The computer went off during a setup

- **GIVEN** a setup that installed an app, and the computer or Endstate stopped before its end
- **WHEN** a person starts Endstate again
- **THEN** the start page says that the setup did not finish, and leads to the history
- **AND** the history shows the setup with each app whose installation the engine had reported, and it can go back
- **AND** it names no settings of that setup, because nobody saw whether they stayed
- **AND** the line of the start page is gone once the person followed it, the setup went back or a later setup ran

#### Scenario: An undo that brought back a part

- **GIVEN** the page of an undo said "Partly undone" or "Nothing was undone"
- **WHEN** a person opens the history
- **THEN** the line of the setup says the same

#### Scenario: Only the settings went back

- **GIVEN** an undo on Windows, which leaves the apps
- **WHEN** a person opens the history
- **THEN** the line of the setup ends with "Settings undone", as a sentence of its own, and only the settings that went back are struck

#### Scenario: Another try that changed nothing

- **GIVEN** a setup, and a later try of it that installed nothing and brought no settings
- **WHEN** a person opens the history
- **THEN** the history opens on the setup that changed something, with its button to undo
- **AND** the later try stands in the list with "nothing new"

### Requirement: The history leads to the undo of one setup

The newest setup that can still go back SHALL have the button "Undo this setup". On Windows the button SHALL be "Undo the settings", and only when settings came. It SHALL open the page that says what goes back, and SHALL change nothing itself. "Cancel", "Done" and Back SHALL lead to the history again. After an undo that is over and changed something, there SHALL be no Back, because "Done" is the way on. While Endstate changes the computer, the button SHALL NOT work, and the view SHALL say why.

#### Scenario: Undo a setup from the history

- **GIVEN** a setup of this computer
- **WHEN** the person presses "Undo this setup", confirms it and presses "Done"
- **THEN** the history shows the setup as undone

#### Scenario: Back before and after the undo

- **GIVEN** the page of an undo that the person opened from the history
- **WHEN** the person presses Back before the undo
- **THEN** the history is there again, and nothing changed
- **AND** once the undo is over and changed something, the page has "Done" and no Back

#### Scenario: An older setup

- **GIVEN** two setups that can go back
- **WHEN** the person opens the older one
- **THEN** it has no button to undo, and says that the setups after it go back first
- **AND** a setup that did not finish has the way back to its save in place of that line

## ADDED Requirements

### Requirement: The history leads back to the save of a setup that did not finish

When a setup did not finish, because an error stopped it or because nobody saw its end, and nothing of it was undone, "History" SHALL offer its save again, because that save can bring the rest.

#### Scenario: The save is still there

- **GIVEN** a setup that was cut off, and its save is where it was
- **WHEN** the person presses "Open this save again"
- **THEN** Set up opens with this save, and nothing is installed before the person starts the setup

#### Scenario: An error stopped the setup

- **GIVEN** a setup that an error stopped, and its save is where it was
- **WHEN** a person opens the setup in the history
- **THEN** the button "Open this save again" is there, also when the setup can go back

#### Scenario: The save has moved

- **GIVEN** a setup that did not finish, and its save is not where it was
- **WHEN** a person opens the setup in the history
- **THEN** the button is "Choose the save", and it leads to the page where the person chooses one
