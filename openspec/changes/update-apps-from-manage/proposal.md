## Why

"Manage this computer" shows which apps have an update and cannot install one. A person must open the package manager of each app, or the app itself.

The engine gains the command `install-updates`. It updates exactly the apps that a person saw, says before the run how often the system will ask for permission, and reports each app.

## What Changes

- Add the button "Update N apps" to Manage. A person can also pick some of these apps, or update one app from its card.
- Ask before the run when there is something to answer: how often the system asks for a yes, and which apps stay as they are, each with the reason.
- Show the run: the app that is being updated, how many are left, and when the system may ask. The person can stop it between two apps.
- Show the result for each app. After a no, the button "Ask again" repeats only the apps that got a no.
- Hide all of this when the engine does not report `commands.install-updates`.

**Not in this change:** the panel "Daily check", the history of saves, "Undo" and "Save them". They follow when the engine's contract for them is fixed. Removing an app, staying on a version and adding an app follow too. A person can pick an app without an update, and the button does not count it.

## Capabilities

### New Capabilities

- `update-apps`: how a person updates apps from Manage: choosing, the question before the run, the run, the questions of the system and the result.

### Modified Capabilities

- `manage-this-computer`: the card of an app can start its update.

## Impact

- New: `src/lib/update-answer.ts`, `src/lib/update-words.ts`, `src/lib/ask-engine.ts`, `src/lib/answer-shape.ts`, `src/lib/use-update-run.ts`, `src/components/app/manage/run-list.tsx`, `src/components/app/manage/run-parts.tsx`, `src/e2e/mock-updates.ts`.
- Changed: `src/components/app/manage/`, `src/lib/manage-answer.ts`, `src/lib/manage-model.ts`, `src/lib/manage-capabilities.ts`, `src/lib/use-manage-look.ts`, `src/lib/streaming-events.ts`, `src/lib/tauri-bridge.ts`, `src/App.tsx`, `src/components/app/intent/intent-landing.tsx`, `src/e2e/mock-manage.ts`, `docs/ux-language.md`.
- Engine: this needs a release with `commands.install-updates`. The engine repository holds its contract.
