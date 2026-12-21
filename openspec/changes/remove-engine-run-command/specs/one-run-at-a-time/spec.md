## ADDED Requirements

### Requirement: One press starts one engine run

The frontend SHALL start at most one engine run for each press of a setup, undo, verify or capture control. A press that arrives while a run is in flight starts nothing.

#### Scenario: Double press starts one run
- **WHEN** a person presses a run control twice before the first press's result is drawn
- **THEN** one engine run starts
- **AND** the second press starts nothing

#### Scenario: A finished run opens the latch
- **WHEN** an engine run ends, whether it succeeds, fails or is cancelled
- **THEN** the next press starts a new run

## REMOVED Requirements

### Requirement: Mutex guard prevents concurrent CLI execution

**Reason**: The host mutex was set only by the `engine_run` command, which has no caller and is removed. The frontend latch above is the guard.

**Migration**: None. No frontend path invoked `engine_run`.

### Requirement: Cancellation releases the mutex

**Reason**: The cancel path released the host mutex that `engine_run` held. With no host mutex, a cancelled run needs no release.

**Migration**: None.
