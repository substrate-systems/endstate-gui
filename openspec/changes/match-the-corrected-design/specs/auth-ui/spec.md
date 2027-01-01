## MODIFIED Requirements

### Requirement: Recovery-key dialog (load-bearing per contract §1)

After successful signup, the GUI SHALL display a recovery-key dialog in the place of the whole window that:

- Renders the 24 BIP39 words as a numbered grid (4 × 6 or 6 × 4)
- Offers three save methods: Save to file, Save as PDF, Copy
- Enables "I have kept my recovery key" (Continue) only after AT LEAST TWO of them were used in this session
- Cannot be dismissed by Escape, pointer-down-outside, a close button, or an
  incoming claim intent
- On Continue, deletes only the temp file at `recoveryKeySavedTo`
- Locks claim routing until the status refresh and navigation complete

The one exception is a file that gives no key: the dialog leads on without saves, keeps the file, and never says that the key is kept.

#### Scenario: Continue disabled until two saves
- **GIVEN** the recovery-key dialog is open with zero saves used
- **WHEN** the user clicks Save to file and the file dialog returns success
- **THEN** the saves-used count becomes 1
- **AND** the Continue button remains disabled

#### Scenario: Continue enables on second save
- **GIVEN** one save method has already been used
- **WHEN** the user clicks Copy to clipboard
- **THEN** the saves-used count becomes 2
- **AND** the Continue button becomes enabled

#### Scenario: PDF save generates valid file
- **WHEN** the user clicks Save as PDF and the file dialog returns a path
- **THEN** the GUI generates a single-page PDF via jspdf containing all 24 words, and the account and the day of the key when they are known
- **AND** writes it to the chosen path
- **AND** marks PDF as saved

#### Scenario: Cannot dismiss without saves
- **GIVEN** the recovery-key dialog is open
- **WHEN** the user presses Escape
- **OR** clicks outside the dialog
- **THEN** the dialog remains open
- **AND** there is no visible close (X) button

#### Scenario: Incoming claim does not interrupt recovery
- **GIVEN** the recovery-key dialog is open
- **WHEN** a valid warm claim intent arrives
- **THEN** the current auth pane and recovery dialog remain mounted
- **AND** the latest incoming intent is deferred in memory

#### Scenario: Temp file cleanup on continue
- **GIVEN** two saves have been used
- **WHEN** the user clicks Continue
- **THEN** the GUI invokes `delete_file_silent` with `recoveryKeySavedTo`
- **AND** completes the status refresh and transitions to the backup pane
- **AND** only then releases any deferred claim intent

#### Scenario: The file with the key cannot be read
- **GIVEN** the sign-up succeeded and the file at `recoveryKeySavedTo` is there but cannot be read
- **WHEN** the dialog opens
- **THEN** it says that the key could not be opened, names the file, and offers "Show the file", "Try again" and "Go on for now"
- **AND** "Go on for now" leads to the account, the file stays, and nothing says that the key is kept
- **AND** the start page has the line about a key that is still in a file

#### Scenario: The file with the key is damaged
- **WHEN** the file can be read and holds no 24 words
- **THEN** the dialog says that the recovery key is lost, and offers "Show the file" and "Go on"
- **AND** the file stays where it is
- **AND** the start page has no line about it, then and after a restart, because no key can be read there

#### Scenario: The file with the key is gone
- **WHEN** the file is not there any more
- **THEN** the dialog says so, and that the key still works if the person moved the file
- **AND** it does not say that the key is lost, and its one button is "Go on"

#### Scenario: A sign-up ended before the key was saved
- **GIVEN** a file that holds a recovery key, or that cannot be read now, is still in the capture cache folder
- **WHEN** the app starts
- **THEN** the cleanup of that folder leaves the file
- **AND** the start page says in a line that the key is still in a file on this computer, and "See it" opens the dialog for that file
- **AND** the dialog does not say that the account works, because that sign-up may not have finished

#### Scenario: The file of a key changes while Endstate is open
- **GIVEN** the start page has the line about a key that is still in a file, also after Endstate could not delete that file
- **WHEN** the person deletes, empties or damages the file, and the window of Endstate gets the focus again or the start page opens again
- **THEN** the line does not count that file any more, and it is gone when no other file holds a key
- **AND** a file that only cannot be opened now keeps its line

#### Scenario: A sign-up fails while Endstate is open
- **WHEN** the error of a sign-up names a file, and the person goes to the start page
- **THEN** the line is there when that file holds 24 words or cannot be opened now, and not when it is damaged or gone

## ADDED Requirements

### Requirement: A recovery key says whose it is

The recovery-key dialog and each copy that is a file SHALL name the account and the day of the key, when the engine's file or the sign-up gives them. The copies of each key SHALL have a default file name of their own. A day that nobody knows SHALL NOT be made up.

#### Scenario: Several files with a key
- **GIVEN** files with the keys of two sign-ups, which name two accounts
- **WHEN** the person presses "See it" and keeps the first key in two ways
- **THEN** the dialog and the copies name the account and the day that stand in the first file
- **AND** "I have kept my recovery key" deletes the first file only
- **AND** the start page still has its line, and "See it" shows the second key, for which no way counts as used
- **AND** the default name of its copy is not the name of the copy of the first key

#### Scenario: The person pastes the whole copy
- **GIVEN** the text file that the dialog saved
- **WHEN** the person pastes all of it as the recovery key to choose a new password
- **THEN** only the 24 words count, and the lines that begin with "#" do not

### Requirement: The file with a recovery key can be found without its path

A text about the engine's file with a recovery key SHALL give the name of the file and name its folder in words, with a button that shows it. A whole path SHALL stand on the screen only when the folder cannot be opened.

#### Scenario: A sign-up fails and its key is in a file
- **WHEN** the error of a sign-up names a file with a recovery key
- **THEN** the form gives the name of the file, says that it is in Endstate's own folder, and has the button "Show the file"

#### Scenario: Endstate cannot delete its own copy
- **WHEN** the person has kept the key in two ways and the file cannot be deleted
- **THEN** a message stays on the screen that names the file and its folder, and has the button "Show the file"

### Requirement: No copy goes into the folder that each start empties

Endstate SHALL refuse its own folder of captures as the place of a copy of a recovery key or of a save file, because the next start deletes the files there. An online save that comes back is a folder, which that start leaves alone. It SHALL say why. A copy that was refused SHALL NOT count as a way in which the key was kept.

#### Scenario: A copy of the key in the folder of captures
- **WHEN** the person presses "Save to file" or "Save as PDF" and chooses that folder, also through a link to it
- **THEN** nothing is written, and a message says that Endstate empties this folder when it starts and that the copy needs another folder
- **AND** the saves-used count stays as it was

#### Scenario: A save in the folder of captures
- **WHEN** the person chooses that folder for the file of a save
- **THEN** nothing is written, and the page gives the same reason and offers another place
