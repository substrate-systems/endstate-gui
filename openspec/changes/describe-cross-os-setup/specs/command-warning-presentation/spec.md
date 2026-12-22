## MODIFIED Requirements

### Requirement: Visible command results present final-envelope warnings

The GUI SHALL present the optional `data.warnings` array from completed setup preview (`apply --dry-run`) and live apply envelopes that reach their existing success or partial-result surfaces. A missing or empty warning array SHALL render no warning region. The GUI SHALL NOT derive the outcome from warning content: it shows the outcome the engine reports, and the engine may report `partial` because of a warning. Hard-error surfaces that receive no setup result data are outside this requirement.

#### Scenario: Preview completes with warnings
- **WHEN** an `apply --dry-run` final envelope contains one or more warnings
- **THEN** the preview result surface displays those warnings
- **AND** retains its normal preview actions and controls

#### Scenario: Apply completes with warnings
- **WHEN** a live apply final envelope contains one or more warnings
- **THEN** the apply result surface displays those warnings
- **AND** retains its engine-authored outcome and item results

#### Scenario: A warning about the one-time setup
- **WHEN** a final envelope contains a `backend_setup_*` warning
- **THEN** the result surface shows it in the one-time setup region and does not repeat it in the command warnings

#### Scenario: Warning field is absent or empty
- **WHEN** the final envelope omits `data.warnings` or provides an empty array
- **THEN** the result surface renders no command-warning region
