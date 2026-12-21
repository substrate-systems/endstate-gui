## ADDED Requirements

### Requirement: Two engine resolution modes

The system SHALL support two engine resolution modes: bundled (production default) and PATH. A saved "script" mode SHALL migrate to bundled.

#### Scenario: Bundled mode launches the staged sidecar
- **WHEN** engineMode is "bundled"
- **THEN** the engine is the executable sidecar that Tauri stages beside the app, or that the Cargo output holds in a development build
- **AND** a missing bundled engine is reported as an error, with no fallback to PATH

#### Scenario: PATH mode resolves from system PATH
- **WHEN** engineMode is "path"
- **THEN** the engine is resolved as "endstate" from system PATH

### Requirement: Unix packages launch a matching engine with its published assets

The desktop build SHALL stage the engine for the package's operating system and CPU architecture. The build SHALL package the engine catalogue and schema and SHALL fail when the catalogue is missing. Published bundle definitions SHALL accompany the engine when present. The package SHALL exclude captured user payload and state.

#### Scenario: An installed Linux desktop app starts its engine

- **WHEN** the installed desktop app requests capabilities
- **THEN** it launches the adjacent executable sidecar, which the Debian package installs as `endstate-engine` beside the app binary, so the `endstate` command on PATH stays the CLI's
- **AND** it passes the Tauri resource directory's engine catalogue and the same writable user state directory as the CLI

#### Scenario: A native Unix development build runs from Cargo output

- **WHEN** the desktop runner starts from Cargo output
- **THEN** the matching executable and its catalogue are available in that layout

### Requirement: Linux release promotion requires package and updater proof

The Linux release SHALL verify its AppImage, deb and rpm packages on x86_64. It SHALL verify updater metadata and signatures before publication. An additional architecture SHALL qualify through its own installed-client, updater and signing proof.

#### Scenario: A desktop target has no installed-client proof

- **WHEN** a CLI release or a developer build succeeds for that target
- **THEN** desktop promotion for that target remains pending

#### Scenario: A built deb or rpm is installed before it ships

- **WHEN** the release workflow has built and signed the Linux packages
- **THEN** it SHALL install the deb on Ubuntu and the rpm on Fedora, run the installed engine from its installed path, upgrade the package with the updater's own install command, and remove it
- **AND** `endstate` on PATH SHALL still resolve to a CLI install after the package installs, because the package installs no `endstate` command and declares no package relation
- **AND** removal SHALL leave none of the package's files behind

#### Scenario: A schedule cannot point into the AppImage mount

- **WHEN** the packaged engine runs with the AppImage's `APPDIR` set
- **THEN** it SHALL report schedule registration as unsupported with the reason `EPHEMERAL_EXECUTABLE`

## REMOVED Requirements

### Requirement: Three engine resolution modes

**Reason**: The script mode no longer exists, and the bundled mode launches the staged sidecar with no PATH fallback.

**Migration**: See "Two engine resolution modes".

## MODIFIED Requirements

### Requirement: Engine tree is included in NSIS installer

The Tauri build SHALL stage the native engine as a sidecar and bundle the catalogue (`engine/catalog/`), module definitions, schema version and, when present, bundle definitions as resources under `engine/`. The Windows installer audit SHALL reject a package that lacks `engine/catalog/`. An in-place upgrade SHALL clear `engine/modules`, `engine/catalog` and `engine/bundles` before it extracts the new ones. The package SHALL NOT contain the former PowerShell script tree.

#### Scenario: Build includes engine tree
- **WHEN** `npm run tauri build` is executed
- **AND** the pinned engine release is staged
- **THEN** the installer includes the engine executable, `engine/catalog/`, `engine/modules/` and `engine/SCHEMA_VERSION`, and `engine/bundles/` when the engine ships it
- **AND** it excludes `engine/bin/`, `engine/engine/`, `engine/drivers/`, `engine/restorers/` and `engine/verifiers/`
