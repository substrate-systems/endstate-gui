# One Run at a Time

## Purpose

A person's press of a run control starts at most one engine process, so a double press cannot run setup, undo, verify or capture twice against the same machine.

## Requirements

### Requirement: One press starts one engine run

The frontend SHALL start at most one engine run for each press of a setup, undo, verify or capture control. A press that arrives while a run is in flight starts nothing.

#### Scenario: Double press starts one run
- **WHEN** a person presses a run control twice before the first press's result is drawn
- **THEN** one engine run starts
- **AND** the second press starts nothing

#### Scenario: A finished run opens the latch
- **WHEN** an engine run ends, whether it succeeds, fails or is cancelled
- **THEN** the next press starts a new run
