## Why

The engine has new answers that the app does not know yet. A save can hold the settings of several versions of an app, settings can wait for the first start of their app, an update of a save can leave settings out, and the daily save can refuse to touch a task that it did not make. Without words for them the app shows a code, a command for a terminal, or nothing.

## What Changes

- Ask on the row of the settings which saved version comes back, only when there is a choice, and send the answer as `--restore-target`.
- Say in plain words why settings have no place yet and what to do: `first_start_needed`, `app_not_in_setup`, `other_version_chosen`, `mapped_target_not_detected` and `mapped_target_incompatible`.
- Say after a run which saved version came, which one is still in the save, and which folder of the app got nothing.
- Take the name of settings from the engine's catalogue (`displayName`), and call settings that no catalogue knows unknown settings.
- Name each app once in the settings before a run.
- Say in plain words which settings of an earlier save are no longer in the save, stay in it although Endstate does not save them any more, or were checked by nobody.
- Show no command as advice, and say what a person can do in the app instead. Only the one-time setup that the app cannot run itself keeps its command, ready to copy.
- Say in the panel "Daily check" why there is no daily run and what to do, with words for each reason, and ask again when the system did not answer.

## Capabilities

### New Capabilities

- `saved-version-choice`: the choice between saved versions of settings, the reasons for settings without a place, and the names of settings.

- `daily-run-reasons`: the words for a daily run that is not there, that belongs to somebody else, or of which nobody knows.

- `engine-advice`: what a screen takes from the texts of the engine, and what it says instead of a command for a terminal.

- `updated-save-notes`: what an updated save says about the settings of the save before it, and about an app that the person left out under another name.

### Modified Capabilities

- `config-generation-presentation`: the card with target IDs goes.

## Impact

- `src/lib/saved-versions.ts`, `setup-look.ts`, `setup-settings.ts`, `setup-scope.ts`, and the screens of a setup.
- The stand-in engine gives out folders as the engine does.
- Every engine that this app accepts for a setup has `apply --restore-target`, so the choice needs no check of its own.
