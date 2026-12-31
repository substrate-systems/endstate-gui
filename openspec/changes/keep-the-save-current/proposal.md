## Why

"Manage this computer" shows what changed since the last save. The save itself gets older with each new app and each update, until a person saves again. A new computer then gets the old state.

The engine now keeps the saves of a computer. It can put changes into the newest one by itself, take a change back, and go back to an earlier save.

## What Changes

- Manage says whether the changes are in the save already. "Save them" puts them in, and "Undo" takes them out again.
- The panel "Daily check" has the switch "Keep it up to date". With it on, Endstate saves once a day and when Manage opens. The daily save on Windows adds no new apps, except packages of Chocolatey. Those come when Manage opens. It adds to the copy on this computer, and no file of the person changes. The panel has "Check once a day" in its place with an older engine. The receipt of a save and the settings have the switch too.
- The view "History" shows each save with its changes. The newest change can be undone, and a save by hand can become the current one again.
- After a save by hand, the engine notes the file as the save of this computer.
- Each part shows only when the engine reports it.

**Not in this change:** a switch that looks for updates, settings in automatic saves, and a history of each step with its time. The engine does not have them.

## Capabilities

### New Capabilities

- `kept-saves`: how a person sees and changes the saves that the engine keeps: "Save them", "Undo", the panel, the history and the note after a save by hand.

### Modified Capabilities

- `manage-this-computer`: the save to compare with comes from the engine, and the look can save.

## Impact

- New: `src/lib/saves-answer.ts`, `src/lib/use-saves.ts`, `src/lib/save-words.ts`, `src/components/app/manage/daily-panel.tsx`, `src/components/app/manage/history-screen.tsx`, `src/e2e/mock-saves.ts`.
- Changed: `src/components/app/manage/`, `src/lib/use-manage-look.ts`, `src/lib/manage-known.ts`, `src/lib/manage-model.ts`, `src/lib/computer-state.ts`, `src/lib/schedule-bridge.ts`, `src/lib/schedule-notices.ts`, `src/App.tsx`, `src/components/layout/app-shell.tsx`, `docs/ux-language.md`.
- Engine: this needs a release with `commands.saves` and `--save-changes` in `commands.schedule.flags`. The engine repository holds its contract.
