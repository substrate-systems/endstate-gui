## Why

The Save flow asks a person to start a scan, then shows a long list of rows, and then opens the file dialog of the system. It does not say what each app brings, it offers no way to leave something out, and it asks for a decision about another operating system that nobody needs to make: an ordinary save already holds what another system can use.

The engine now says more. `capture` gives a reason when it did not save the settings of an app, `capture --exclude` leaves out what the person names, and `plan --target` says what a saved file does on another system without a second computer. This change puts these answers on one screen.

## What Changes

- Look for the apps as soon as the person opens Save. There is no page before it, and no button that starts the scan.
- Show every app as a tile in one tray, with a search, a list view, and counts that filter the tray.
- Open a card beside an app: what is saved of its settings, why settings are missing, where the app was found, and what becomes of it on another system.
- Leave out an app, its settings, or a whole group. The save then runs again with what the person left out, and the receipt shows the answer of that run.
- Say for the other operating system how many apps install by themselves, need a choice or stay behind, when the engine lists `--target`.
- Name the file on the screen and save it to the folder of Endstate, to another folder, or to the online backup. Ask before a file is replaced.
- End with a receipt: what was saved, where it is, what is not in it, and the next step.
- Start the automatic backup after the person saved, and not after the scan. A scan alone sends nothing.
- **Remove** the tick "Move to another operating system" from the Save flow. An ordinary save holds the same portable preferences and more, so one file serves each system.

## Not in this change

- The start screen and the screen that manages the computer.
- Documents and photos, a drive as a place, versions to stay on, and links. Nothing on the screen mentions them.
- Set up. It gets its own change.

## Impact

- `src/components/app/save/`, `src/components/app/board/`, `src/lib/save-model.ts`, `src/components/app/intent/save-flow.tsx`, `src/App.tsx`, `src/components/layout/`.
- The answer of `capture` gets more fields: `names`, `excludeId`, `moduleIds`, `keepsSettingIds`, `settingIdsByModule` and `modulesWithoutApp`. The capabilities get `features.captureNames`. An engine without it cannot be used for Save, and the screen says what to update. An engine without `--target` shows the same screen without that part.
