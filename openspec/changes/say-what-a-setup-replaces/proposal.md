## Why

A setup can replace a settings file that is already here, and no screen says so before or after. Programs also stand in lists under names that are made from a module ID and are not theirs.

## What Changes

- Before a setup, the part about the settings names the apps with settings here that the setup replaces, and the details mark them. After it, the result says so too.
- Lists of settings use the names of the apps, not names made from a module.

## Capabilities

### Modified Capabilities

This capability comes from a change that is still open, `set-up-apps-on-one-screen`, which is archived before this one.

- `setup-screen`: settings that are already here, and the names of settings.

## Impact

The app reads `targetExisted` of the `restore-item` events, which the engine sends already. For the names it asks `plan --target` once for each save, when a name is missing. No engine command is added.
