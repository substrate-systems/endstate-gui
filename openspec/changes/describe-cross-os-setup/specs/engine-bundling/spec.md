## ADDED Requirements

### Requirement: Unix packages launch a matching engine with its published assets

The desktop build SHALL stage the engine for the package's operating system and CPU architecture. The build SHALL package the published engine catalogue and schema. Published bundle definitions and catalogue assets SHALL accompany the engine when present. The package SHALL exclude captured user payload and state.

#### Scenario: An installed Linux desktop app starts its engine

- **WHEN** the installed desktop app requests capabilities
- **THEN** it launches the adjacent executable sidecar
- **AND** it passes the Tauri resource directory's engine catalogue and an independent writable user state path

#### Scenario: A native Unix development build runs from Cargo output

- **WHEN** the desktop runner starts from Cargo output
- **THEN** the matching executable and its catalogue are available in that layout

### Requirement: Linux release promotion requires package and updater proof

The initial Linux release SHALL verify AppImage and deb packages on advertised architectures. It SHALL verify updater metadata and signatures before publication. An RPM or an additional architecture SHALL qualify through its own installed-client, updater and signing proof.

#### Scenario: A desktop target has no installed-client proof

- **WHEN** a CLI release or a developer build succeeds for that target
- **THEN** desktop promotion for that target remains pending
