## ADDED Requirements

### Requirement: Saves from another system can be imported

The shared validator SHALL accept a capture with `captureModule.schemaVersion` 3 when its `sourcePlatform` is `windows`, `linux` or `darwin` and `evidence.platform`, if present, is the same. It SHALL accept `evidence.type` `desktop` only with schema version 3, platform `linux`, backend `gsettings` or `kconfig`, and no `appId`, `ref` or `driver`. It SHALL refuse every evidence type other than `package`, `path` and `desktop`.

#### Scenario: A Linux save holds settings of the desktop

- **WHEN** a capture has `evidence.type` `desktop`, backend `gsettings` or `kconfig`, platform `linux` and module schema version 3
- **THEN** local profile validation reports the profile valid

#### Scenario: The capture names no system

- **WHEN** a capture with module schema version 3 has no supported `sourcePlatform`
- **THEN** local profile validation reports `INVALID_CONFIG_CAPTURE`
