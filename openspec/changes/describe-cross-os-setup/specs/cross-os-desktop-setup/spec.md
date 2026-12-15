## ADDED Requirements

### Requirement: Linux uses the engine's discovery and setup workflows

The desktop app SHALL offer capture and setup through its standard controls on Linux. The engine SHALL determine discovery sources, ownership, portability and package availability. The GUI SHALL display reported gaps and unsupported operations without claiming they succeeded.

#### Scenario: A setup contains a mix of transferable and unresolved items

- **WHEN** the user previews the setup on the current computer
- **THEN** the GUI shows the engine's matches, skipped items and relevant settings
- **AND** the GUI leaves uncertain outcomes visible

#### Scenario: An app needs a native system package

- **WHEN** the engine reports a native package transport and a separate approval requirement
- **THEN** the GUI shows the reported installer and package details
- **AND** choosing the app SHALL NOT grant administrator approval or trigger elevation

### Requirement: Destination choices are private and explicit

The GUI SHALL present only options supplied by the engine for the current destination. Alternative choices, lossy matches and non-free packages SHALL require explicit selection. The GUI SHALL keep each choice in private local app data for that destination profile.

#### Scenario: A preference needs a playback device

- **WHEN** the engine offers destination playback devices for a setting
- **THEN** the GUI offers the listed devices and an option to keep the current output
- **AND** the GUI previews the saved destination choice before applying it

#### Scenario: An app needs both lossy and non-free consent

- **WHEN** the engine reports both requirements for an app
- **THEN** the GUI presents separate controls for each approval
- **AND** approving one does not supply the other or grant administrative permission

#### Scenario: The user changes an app choice

- **WHEN** the user selects an engine-supplied option, skips the app or clears a saved choice
- **THEN** the GUI refreshes the preview with the updated choices
- **AND** apply and verify use those choices for the same destination profile

### Requirement: Settings outcomes and run undo use the engine's result

The GUI SHALL show portable settings outcomes from the completed command. It SHALL show failed, skipped and unknown outcomes separately. It SHALL preserve the existing explicit consent to restore selected modules.

#### Scenario: The user reviews undo for a completed run

- **WHEN** the engine returned a state run ID and the user requests undo
- **THEN** the GUI requests a dry run for that ID
- **AND** it offers confirmation only after the engine returns a successful preview
- **AND** a confirmed undo uses the same ID and shows the engine's terminal result
