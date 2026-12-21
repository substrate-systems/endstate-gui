# One Run at a Time

## Purpose

A person's press of a run control starts one run sequence, so a double press cannot run setup, undo, verify or capture twice against the same machine. A sequence is the engine calls that one press makes: undo makes up to three, and a setup applies, then verifies.

## Requirements

### Requirement: One press starts one run sequence

The frontend SHALL start at most one run sequence for each press of a setup, undo, verify or capture control. A press that arrives while a sequence is in flight starts nothing.

#### Scenario: Double press starts one sequence
- **WHEN** a person presses a run control twice before the first press's result is drawn
- **THEN** one run sequence starts
- **AND** the second press starts nothing

#### Scenario: A finished sequence opens the latch
- **WHEN** a run sequence ends, whether it succeeds, fails or is cancelled
- **THEN** the next press starts a new run sequence
