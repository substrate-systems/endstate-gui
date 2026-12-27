## MODIFIED Requirements

### Requirement: Version-compatible shared local profile validation

The production Tauri validator and browser-bridge validator SHALL delegate to one shared validator that accepts structurally valid profile manifests with exact integer version 1 or version 2, and version 3 with an exact integer `form` 1 or 2. It SHALL validate a version 3 manifest as the version that its `form` names. Fractional, unsupported, and structurally invalid manifests SHALL remain invalid. Focused shared-validator tests SHALL run in pull-request CI.

#### Scenario: Version 1 profile remains valid
- **WHEN** a manifest contains numeric `version: 1` and an apps array
- **THEN** local profile validation reports it valid

#### Scenario: Version 2 capture bundle is valid
- **WHEN** a self-contained capture manifest contains numeric `version: 2`, an apps array, and a nonempty top-level `configCaptures[]` whose provenance and payload records satisfy the engine 2.24.2 structural-isolation contract
- **THEN** local profile validation reports it valid

#### Scenario: Include-dependent version 2 root is rejected at the GUI import boundary
- **WHEN** an imported version 2 root manifest omits top-level `configCaptures[]` and relies on external includes for provenance
- **THEN** local profile validation reports `INVALID_CONFIG_CAPTURE`
- **AND** the GUI does not commit the import, because bare imports cannot preserve an external include graph and capture ZIPs are required to be self-contained

#### Scenario: Generation and legacy lanes remain structurally isolated
- **WHEN** a manifest exposes a generation payload through flat restore fallback, overlaps generation and legacy payload roots, or contains inconsistent legacy lane, module, or restore attribution
- **THEN** local profile validation reports the engine-compatible structural error
- **AND** the invalid manifest is not committed

#### Scenario: Unsupported future version is rejected
- **WHEN** a manifest contains a version above 3
- **THEN** local profile validation reports `UNSUPPORTED_VERSION`
- **AND** its message says that a newer Endstate made the setup and that an update of Endstate can use it

#### Scenario: A save with a left-out app is read by its form
- **WHEN** a manifest contains `version: 3` and `form: 2`, and the rest of it is a valid version 2 manifest
- **THEN** local profile validation reports it valid

#### Scenario: Version 3 without a usable form is rejected
- **WHEN** a manifest contains `version: 3` and no `form`, or one other than 1 or 2
- **THEN** local profile validation reports `UNSUPPORTED_VERSION`

#### Scenario: Fractional version is rejected
- **WHEN** a manifest contains numeric `version: 2.5`
- **THEN** local profile validation reports `UNSUPPORTED_VERSION`
