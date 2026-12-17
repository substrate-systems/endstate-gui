## ADDED Requirements

### Requirement: Unix packages launch a matching engine with its published assets

The desktop build SHALL stage the engine for the package's operating system and CPU architecture. The build SHALL package the published engine catalogue and schema and SHALL fail when the catalogue is missing. Published bundle definitions SHALL accompany the engine when present. The package SHALL exclude captured user payload and state.

#### Scenario: An installed Linux desktop app starts its engine

- **WHEN** the installed desktop app requests capabilities
- **THEN** it launches the adjacent executable sidecar
- **AND** it passes the Tauri resource directory's engine catalogue and the same writable user state directory as the CLI

#### Scenario: A native Unix development build runs from Cargo output

- **WHEN** the desktop runner starts from Cargo output
- **THEN** the matching executable and its catalogue are available in that layout

### Requirement: Linux release promotion requires package and updater proof

The initial Linux release SHALL verify AppImage and deb packages on advertised architectures. It SHALL verify updater metadata and signatures before publication. An RPM or an additional architecture SHALL qualify through its own installed-client, updater and signing proof.

#### Scenario: A desktop target has no installed-client proof

- **WHEN** a CLI release or a developer build succeeds for that target
- **THEN** desktop promotion for that target remains pending

## MODIFIED Requirements

### Requirement: Three engine resolution modes

The system SHALL support three engine resolution modes: bundled (production default), PATH, and script.

#### Scenario: Bundled mode resolves from resource directory
- **WHEN** engineMode is "bundled"
- **AND** the app is running as an installed production build
- **THEN** the engine is the executable sidecar that Tauri stages beside the app
- **AND** its catalogue is read from the Tauri resource directory

#### Scenario: Bundled mode falls back in dev
- **WHEN** engineMode is "bundled"
- **AND** the app is running from Cargo output
- **THEN** the matching sidecar and its catalogue are available in that layout
- **AND** a missing bundled engine is reported as an error, with no fallback to PATH

#### Scenario: PATH mode resolves from system PATH
- **WHEN** engineMode is "path"
- **THEN** the engine is resolved as "endstate" from system PATH

#### Scenario: Script mode uses configured path
- **WHEN** engineMode is "script"
- **THEN** the engine is resolved from the user-configured script path

### Requirement: Engine tree is included in NSIS installer

The Tauri build SHALL stage the native engine as a sidecar and bundle the published catalogue, bundle definitions and schema version as resources under `engine/`. The package SHALL NOT contain the former PowerShell script tree.

#### Scenario: Build includes engine tree
- **WHEN** `npm run tauri build` is executed
- **AND** the pinned engine release is staged
- **THEN** the installer includes the engine executable, `engine/modules/`, `engine/bundles/` and `engine/SCHEMA_VERSION`
- **AND** it excludes `engine/bin/`, `engine/engine/`, `engine/drivers/`, `engine/restorers/` and `engine/verifiers/`
