## Why

The desktop app needs a native Linux engine and a way to review which parts of a setup can transfer to the current computer.

## What Changes

- Bundle the native engine and its published assets for the target platform. Keep engine state in the user state directory.
- Use the existing capture and setup flows on Linux. Show the mappings, settings and unresolved items reported by the engine.
- Save explicit destination choices locally. Show run-specific undo as a preview followed by confirmation.
- Verify AppImage and deb before any Linux release. Require signed updater metadata for each advertised target.

## Capabilities

### New Capabilities

- `cross-os-desktop-setup`: Review, apply, verify and undo a setup on a different platform.

### Modified Capabilities

- `engine-bundling`: Stage and resolve the target engine and its catalogue on Unix.

## Impact

The desktop app uses the engine's JSON contract and keeps the existing Windows setup workflow. Publishing Linux packages and macOS parity require their own acceptance evidence.
