## Why

A save can hold settings of programs that have no counterpart on the new computer, such as a program for Windows alone. The result of a setup does not name these programs, so a person does not learn that the save still has their settings. Nobody can get at those files either.

## What Changes

- “What stays in the save” names every program whose settings stay there, before the setup and after it. It does so for a setup of a part, with the settings switched off, and for a save from the same system.
- Each program stands there once.
- One button writes those settings into an ordinary folder and opens it. Before it writes, the dialog says which programs the engine found, and that the files have no password and can hold private data or a login.
- Without the engine command there is no button. The list of the settings names these programs before the setup, as it did, and the new list does so after it.

## Capabilities

### Modified Capabilities

This capability comes from a change that is still open, `set-up-apps-on-one-screen`, which is archived before this one.

- `setup-screen`: what stays in the save, and the way to its files.

## Impact

The app calls `extract-settings`, first as a dry run, when `capabilities` names it. The command makes a new folder in the home folder of the person. A small command of the app finds a free name for that folder.
