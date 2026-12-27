## MODIFIED Requirements

### Requirement: Build Windows installers in CI

The release workflow SHALL build Tauri Windows installers (NSIS `.exe` and MSI `.msi`) on a `windows-latest` runner when a `gui-v*` tag is pushed. A separate step after the build SHALL sign them, using ed25519 keys sourced from GitHub Actions secrets.

#### Scenario: Tag push triggers installer build

- **WHEN** a tag matching `gui-v*` is pushed
- **THEN** the workflow SHALL build the Go engine with version ldflags from `VERSION` and `SCHEMA_VERSION`
- **AND** the workflow SHALL run `tauri build` to produce NSIS and MSI installers, then sign them
- **AND** `tauri-apps/tauri-action` SHALL upload the installers and their signatures

#### Scenario: Engine binary has embedded version info

- **WHEN** the Go engine is built in CI
- **THEN** the binary SHALL have `config.version` and `config.schemaVersion` set via `-ldflags` matching the values in the engine repo's `VERSION` and `SCHEMA_VERSION` files

#### Scenario: Signing environment sourced from secrets

- **WHEN** the signing step runs
- **THEN** `TAURI_SIGNING_PRIVATE_KEY` SHALL be set from the GitHub Actions secret of the same name
- **AND** `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` SHALL be set from the GitHub Actions secret of the same name

#### Scenario: Missing signing secrets fail the build

- **WHEN** the signing step runs and `TAURI_SIGNING_PRIVATE_KEY` is unset, or the key cannot be read with `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
- **THEN** the step SHALL fail the job and nothing SHALL be uploaded
