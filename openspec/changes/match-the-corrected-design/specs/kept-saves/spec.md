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

## ADDED Requirements

### Requirement: The history leads back to the save of a cut-off setup

When nobody saw the end of a setup and nothing of it was undone, "History" SHALL offer its save again, because that save can bring the rest.

#### Scenario: The save is still there

- **GIVEN** a setup that was cut off, and its save is where it was
- **WHEN** the person presses "Open this save again"
- **THEN** Set up opens with this save, and nothing is installed before the person starts the setup

#### Scenario: The save has moved

- **GIVEN** a setup that was cut off, and its save is not where it was
- **WHEN** a person opens the setup in the history
- **THEN** the button is "Choose the save", and it leads to the page where the person chooses one
