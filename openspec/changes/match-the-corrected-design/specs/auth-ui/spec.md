## MODIFIED Requirements

### Requirement: Recovery-key dialog (load-bearing per contract §1)

After successful signup, the GUI SHALL display a recovery-key dialog in the place of the whole window that:

- Renders the 24 BIP39 words as a numbered grid (4 columns × 6 rows or 6 × 4)
- Offers three save methods: Save to file, Save as PDF, Copy to clipboard
- Tracks which methods have been used by the user during this dialog session
- Enables "I have kept my recovery key" (Continue, below) only when AT LEAST TWO save methods have been used
- Cannot be dismissed by Escape, pointer-down-outside, any close button, or an
  incoming claim intent
- On Continue, deletes the temp recovery-key file at `recoveryKeySavedTo`
- Keeps claim routing locked until post-authentication status refresh and
  navigation complete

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
- **THEN** the GUI generates a single-page PDF via jspdf containing all 24 words and the current date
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
- **THEN** the GUI invokes `delete_temp_file` with `recoveryKeySavedTo`
- **AND** completes the status refresh and transitions to the backup pane
- **AND** only then releases any deferred claim intent

#### Scenario: The file with the key cannot be read
- **GIVEN** the sign-up succeeded and the file at `recoveryKeySavedTo` is there but cannot be read
- **WHEN** the dialog opens
- **THEN** it says that the key could not be read, names the file, and offers "Try again" and "Show the file"
- **AND** it does not complete, so nothing says that the key is kept

#### Scenario: The file with the key is damaged or gone
- **WHEN** the file holds no 24 words, or is not there any more
- **THEN** the dialog says that the recovery key is lost, and its one button "Go on" leads to the account
- **AND** a damaged file stays where it is

#### Scenario: A sign-up ended before the key was saved
- **GIVEN** a file with a recovery key is still in the capture cache folder
- **WHEN** the app starts
- **THEN** the cleanup of that folder leaves the file
- **AND** the start page says in a line that the key is still in a file on this computer, and "See it" opens the dialog for that file
- **AND** the dialog does not say that the account works, because that sign-up may not have finished
