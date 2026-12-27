## MODIFIED Requirements

### Requirement: GUI Renders Engine-Owned Config Resolution Results

With `configResolutions[]` in an answer the GUI SHALL show the engine's `label` of each row, its words for the `reason` or else the `resolution`, what a person can do, and the `status` in words. The engine's `message` SHALL stand in the details, and on the row where the app has no words for the `reason` or the engine uses it for more than one cause. The GUI SHALL NOT work out compatibility from versions, generations, candidates, migration paths or module definitions. After a run it SHALL show rows only when the run was to bring settings, and it SHALL NOT filter rows by `status`.

#### Scenario: Four distilled states are rendered from the engine

- **WHEN** the engine supplies direct, migrate, unknown or legacy-unverified, and incompatible rows with the labels Compatible, Will be upgraded, Compatibility unknown, and Not supported
- **THEN** the GUI displays those supplied labels verbatim
- **AND** says below each what it means for the settings, in its own words

#### Scenario: Completed rollback result remains engine-owned

- **WHEN** the final envelope reports `status: "rolled_back"` or `status: "rollback_failed"`
- **THEN** the GUI displays that terminal status in words, with its words for the `reason`
- **AND** does not replace the primary failure reason with a GUI-authored rollback classification

#### Scenario: Config-free input keeps the existing view

- **WHEN** an apply envelope omits configuration-resolution fields
- **THEN** the GUI does not render an empty configuration-resolution section
- **AND** existing application preview and result behavior remains available

#### Scenario: Install-only apply presents no configuration cards

- **WHEN** a completed apply envelope carries `configResolutions[]` but the restore intent is "apps-only"
- **THEN** the GUI does not present any configuration resolution cards
- **AND** the application result summary remains available

### Requirement: GUI Groups Redundant Config Resolutions

The GUI SHALL group rows with the same `resolution`, `label` and words for the reason, with one card per group. A card SHALL show these words as its heading, the `label`, the number and names of its settings, each distinct advice once, and each `status` in words. A row with the reason `ambiguous_target_instance` SHALL have a card of its own. A `direct` group SHALL be one quiet line without a card.

#### Scenario: Repeated same-verdict rows collapse into one card

- **WHEN** the engine supplies ten `legacy_unverified` rows sharing one label and one message
- **THEN** the GUI renders a single group card for those rows
- **AND** shows the shared words once and a count of ten settings

#### Scenario: Distinct engine messages stay in separate cards

- **WHEN** two rows share a resolution and label, and their messages differ because their reasons do
- **THEN** the GUI renders one card per reason

#### Scenario: Ambiguous target rows stay individual

- **WHEN** rows report `ambiguous_target_instance`
- **THEN** the GUI renders each such row as its own card with its own target selector
- **AND** does not collapse them into a group even when their label and message match

#### Scenario: Direct confirmations render as a quiet line

- **WHEN** the engine supplies `direct` "Compatible" rows
- **THEN** the GUI renders a single muted line for that group
- **AND** shows no card border and no terminal status tag

#### Scenario: Grouped provenance stays behind one disclosure

- **WHEN** a group card renders and the show-details setting is on
- **THEN** the GUI exposes one "Configuration details" disclosure containing a section per member
- **AND** each member section keeps its portable provenance collapsed until requested

#### Scenario: Legacy warning stays visible before execution

- **WHEN** a `legacy_unverified` group card renders
- **THEN** the engine-authored warning label, message, and remediation are visible at the top level of the card
- **AND** are not placed inside the provenance disclosure

## REMOVED Requirements

### Requirement: GUI Collects Explicit Target Mappings Without Guessing

**Reason**: The choice was a field with internal IDs on a card of its own, below the ticks. It is now a question in plain words on the row of the settings, and the engine offers it also when it has taken a version itself.

**Migration**: Use **The person chooses a saved version only when there is a choice** of `saved-version-choice`. An `INVALID_RESTORE_TARGET` error is shown like every other error of a look.
