## Why

Endstate can save a computer and set up another one. Between those two moments a person cannot see what is installed, what has an update, or what is different from the last save. The only sign is a chip that says "3 apps drifted since your snapshot".

The engine gains two commands for this. `scan` lists the installed apps and compares them with a save. `updates` lists the apps for which a package manager offers an update. This change gives them a screen.

## What Changes

- Add a third door to the start screen, "Manage this computer", beside Save and Set up. It has its own colour and shows the number of updates that the last check found.
- Remove the chip "N apps drifted since your snapshot". The changes are on the new screen.
- Move the reports about the daily check and about uploads from that chip to lines of their own below the doors. A failed check and a waiting upload both show.
- Add the screen "Manage this computer". It only looks. It scans, then looks for updates, and shows each app as an icon or in a list.
- Show an app's name, maker, version and what changed on a card.
- Say what was not checked, and why. "Not checked" never counts as "nothing changed" or as "no updates".
- Offer a save to a person without one. "Check once a day" is there too, and works after the first save.
- Leave the door out when the engine does not report `commands.scan`.
- Keep the names "Daily check" and "By hand" in one file.
- Add the words of the screen to `docs/ux-language.md`: "Gone", not "Missing", for an app that is in the save and no longer on the computer.

**Not in this change:** the screen updates, saves, removes and installs nothing, and it has no button for any of these. The groups for tools and for settings follow when the engine reports them.

## Capabilities

### New Capabilities

- `manage-this-computer`: the screen that shows the installed apps, their updates and their changes, and how it speaks of what nobody checked.

### Modified Capabilities

- `flow-selector-entry`: the start screen has three doors, a number on the third, and lines for the daily check and for uploads.

## Impact

- New: `src/components/app/manage/`, `src/lib/manage-answer.ts`, `src/lib/manage-model.ts`, `src/lib/manage-names.ts`, `src/lib/manage-capabilities.ts`, `src/lib/use-manage-look.ts`, `src/lib/last-update-check.ts`, `src/lib/schedule-notices.ts`, `src/components/ui/anchored-dialog.tsx`, `src/e2e/mock-manage.ts`.
- Changed: `src/App.tsx`, `src/components/layout/app-shell.tsx`, `src/components/layout/command-palette.tsx`, `src/components/app/intent/intent-landing.tsx`, `src/lib/streaming-events.ts`, `src/lib/storage.ts`, `src/e2e/mock-engine.ts`, `src/styles/globals.css`, `tailwind.config.js`, `docs/ux-language.md`.
- Engine: this needs a release with `commands.scan` and `commands.updates`. The engine repository holds their contract.
