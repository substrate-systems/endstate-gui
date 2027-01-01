## MODIFIED Requirements

### Requirement: Native Save has an explicit completion state

After a capture file is saved, the GUI SHALL preserve the capture result and display a completion state with the saved filename and place. It SHALL offer Done, which leads to the start screen. Back SHALL lead to the same capture, for another file. It SHALL offer "Show the file" when the native save path is known.

#### Scenario: Native capture save succeeds
- **WHEN** the capture artifact is copied to the chosen place
- **THEN** the GUI displays `Saved` with the filename, or `Saved and locked` for a file with a password
- **AND** provides Done and "Show the file"

#### Scenario: Browser download succeeds
- **WHEN** the web flow starts a capture download without a known filesystem path
- **THEN** the GUI displays the saved completion state
- **AND** omits "Show the file"

#### Scenario: User returns home
- **WHEN** the user activates Done from the saved completion state
- **THEN** the primary start surface is displayed

#### Scenario: User saves another copy
- **WHEN** the user goes back from the saved completion state
- **THEN** the same preserved capture result is offered with a name and a place again

#### Scenario: Retried second-save cancellation preserves completion
- **WHEN** a second save fails, the user retries, and then cancels
- **THEN** the GUI returns to the original completion state and preserves its saved path
