# Show the wait

## Why

A look for the apps can take more than a minute, and the screen looked still in that time: the apps were dim, and one
grey line named the stage. The settings of an app could stand beside it as a second tile.

## What Changes

- A look has one card with its step, the time since it began and a ring that turns. Waiting for another run has the same.
- The apps of the last look are bright and still. All names stand there at once and get their icons where they are.
- Nothing is counted or marked before the engine reads the settings.
- An app and its settings are one tile, as the engine says. Settings that no app on the list owns stand after all apps and
  count as none, with the icon of their program or its letters.
- Save and Manage have the same look.
- The row of an online save says "Deleting" from the yes until the list is read again.
- The history says of a setup that did not finish why it has no undo, and denies an undo only when it knows that no settings came.

## Decisions

- **The step is a word of the engine.** `scan` has no stages, so Manage names only the first step.
- **`packaging` is no step during a look.** The engine packs its answer, and a person waits for nothing new.
- **The icon is found by a name, the owner never.** `modulesWithoutApp` has no icon.

## Impact

- Affected specs: `apps-in-sight`, `capture-progress-feedback`, `gui-thin-layer`, `save-screen`, `manage-this-computer`,
  `profile-contents-inspection`, `kept-saves`, `setup-screen`
- Archive after `save-apps-on-one-screen`, `keep-the-apps-in-sight`, `add-manage-this-computer` and
  `match-the-corrected-design`.
- Code: `src/components/app/`, `src/lib/`
