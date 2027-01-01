## MODIFIED Requirements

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
- **AND** a setup that did not finish says this too, and has the way back to its save beside it

### Requirement: The history leads back to the save of a setup that did not finish

When a setup did not finish, because an error stopped it or because nobody saw its end, and nothing of it was undone, "History" SHALL offer its save again, because that save can bring the rest. "History" SHALL say that there is no undo only when the settings were off or the engine said that none came.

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

#### Scenario: The engine ended while it wrote settings

- **GIVEN** a setup with its settings on, and the engine ended after it began to write them and gave no answer
- **WHEN** a person opens the setup in the history
- **THEN** the line says that some settings may have come back already, and where the person sees what can go back
