## MODIFIED Requirements

### Requirement: ZIP import completes only after activation

The GUI SHALL report a ZIP import as successful only after a copy of the file, the engine's `profile inspect` of that copy, and a rename that replaces nothing. After that rename the GUI SHALL NOT report the import as failed. A successful import SHALL open the imported profile in the setup review flow without automatically executing Apply. Bare-manifest imports SHALL be validated by the app's own validator before they are committed and SHALL NOT overwrite an existing profile.

#### Scenario: Valid version 2 bundle import
- **WHEN** the user imports a ZIP and the engine's `profile inspect` reads the copy without refusing it
- **THEN** the copy gets the name of the file by a rename that replaces nothing
- **AND** the message is "Endstate added “NAME”. Endstate does not look for commands in the settings of a save. Use a save only from someone you trust.", with the stored name
- **AND** on the page "Set up from what?" it stands below the title, and covers no title and no control
- **AND** nothing that the list of saves then shows takes that message back
- **AND** when the list can be read, the save file has a row there under its stored name

#### Scenario: The copy has a name that the list leaves out
- **WHEN** the import of a save file starts
- **THEN** the GUI copies its bytes into the folder of the saves under a name that starts with `.endstate-import-` and ends in the file's own ending, `.endstate` or `.zip`
- **AND** gives the path of that copy to `profile inspect`
- **AND** the copy and that question run on a thread that is not the window's
- **AND** the list of saves does not show the copy

#### Scenario: Extracted manifest fails validation
- **WHEN** the engine cannot read the setup in the copy, because it is invalid or unsupported
- **THEN** the GUI reports import failure with the engine's message and advice
- **AND** the copy is removed
- **AND** does not show an import-success message

#### Scenario: Unsafe ZIP entry is rejected
- **WHEN** the engine refuses the copy
- **THEN** the import fails with the engine's words: "“NAME” can’t be opened: " followed by the message and the advice of the engine, both whole
- **AND** the GUI shows nothing else of the engine's answer
- **AND** the copy is removed, so that no partial or committed profile is left in the profiles directory

#### Scenario: Browse, drop and double-click
- **WHEN** a save file comes by the file dialog, by a drop or by a double-click
- **THEN** one function handles it, in the same steps

#### Scenario: The save file is in the folder of the saves
- **WHEN** a person opens a save file that lies in the folder of the saves itself
- **THEN** the GUI makes no second copy and shows the row of that file
- **AND** with an engine that is too old for save files, it asks the engine nothing about that file

#### Scenario: Another file of that name is there already
- **WHEN** the folder of the saves holds another file with the name of the imported save file
- **THEN** the rename replaces nothing
- **AND** the save is stored under that name with a number, which the success message shows

#### Scenario: An import fails for a reason that is not the engine's
- **WHEN** a step of the import fails and the engine gave no message for it
- **THEN** the GUI reports the failure in its own words, within its limit of length for them
- **AND** the copy is removed

#### Scenario: The engine is too old for save files
- **WHEN** `capabilities` answered without `features.profileArchives` and the user imports a save file
- **THEN** nothing is written
- **AND** the GUI says "The engine of Endstate is too old for save files. Update Endstate.", or, when the person chose an engine, "The engine that you chose in Settings is too old for save files. Update it, or choose the bundled one in Settings."

#### Scenario: The engine did not say what it can do
- **WHEN** `capabilities` gave no answer and the user imports a save file
- **THEN** nothing is written
- **AND** the GUI says "Endstate could not read what its engine can do. Restart Endstate and try again."

#### Scenario: A copy that an earlier import left behind
- **WHEN** the app starts and the folder of the saves holds such a copy that is older than a day
- **THEN** the app removes it

#### Scenario: Invalid bare manifest cannot replace a profile
- **WHEN** an imported manifest has the same filename as an existing profile but fails validation
- **THEN** the existing profile remains unchanged
- **AND** the invalid manifest is not committed

#### Scenario: Import does not execute setup
- **WHEN** a valid imported profile is selected and its review surface opens
- **THEN** no Apply command starts until the user explicitly requests it

#### Scenario: Native drop opens visible setup review
- **WHEN** the user drops a supported profile file anywhere in the native window while the engine and import coordinator are idle
- **THEN** the GUI routes to the Setup flow before import preview begins
- **AND** concurrent native drops are rejected until the active import preview settles

#### Scenario: Native drop is blocked during engine work
- **WHEN** capture, preview, apply, or another profile import is active
- **THEN** a native profile drop is rejected before any staging or import command runs
- **AND** the GUI explains that the current operation must finish first
