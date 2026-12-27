## Why

The desktop app needs a native Linux engine and a way to review which parts of a setup can transfer to the current computer.

## What Changes

- Bundle the native engine and its catalogue assets for the target platform. On Linux and macOS, keep engine state in the user state directory.
- Use the existing capture and setup flows on Linux. Show the mappings, settings and unresolved items reported by the engine.
- Save explicit destination choices locally. Undo a run as one preview followed by one confirmation, on Linux and macOS, covering the apps, app preferences, settings and files that the run changed, and say which part was undone and which was not.
- Verify AppImage and deb before any Linux release. Require signed updater metadata for each advertised target.

## Capabilities

### New Capabilities

- `cross-os-desktop-setup`: Review, apply, verify and undo a setup on a different platform.

### Modified Capabilities

- `engine-bundling`: Stage and resolve the target engine and its catalogue on Unix.

## Impact

The desktop app uses the engine's JSON contract. The Windows setup flow keeps its Undo settings for restored configuration files and hides run undo until a real-engine Windows run passes; Linux and macOS offer run undo. Publishing Linux packages and macOS parity require their own acceptance evidence.
