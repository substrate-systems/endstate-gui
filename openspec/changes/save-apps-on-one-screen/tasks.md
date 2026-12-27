## 1. Model

- [x] 1.1 Build the rows, counts and `--exclude` ids of the screen from the capture answer (`src/lib/save-model.ts`), with a test for each reason of the engine, for shared settings, for packages and for an answer without optional fields.
- [x] 1.2 Read `plan --target` into one word per app (`src/lib/other-system.ts`).
- [x] 1.3 Check a file name, and find a free one (`src/lib/save-name.ts`).
- [x] 1.4 Say from one table what is known to be in the file and what is not (`src/lib/save-known.ts`).
- [x] 1.5 Keep one choice for each app and each group of settings, make the table of the save and its `--exclude` list, and compare it with the answer that wrote the file (`src/lib/save-choices.ts`). Prove it with random walks over looks, choices and saves on the rendered page, against a stand-in that gives the recorded answers of the engine, and judge each line against what happened (`src/test/save-engine/history.ts`).

## 2. Shared parts

- [x] 2.1 Build the tray, the list, the counts, the search and the bar of a flow (`src/components/app/board/`), with one stop of the Tab key and "More below".

## 3. The Save screen

- [x] 3.1 Start one capture when the screen opens, and show the scan.
- [x] 3.2 Show the apps, the card and what is left out.
- [x] 3.3 Name, place, and the question before a file is replaced.
- [x] 3.4 Receipt, with what is not in the file.
- [x] 3.5 Move the automatic backup behind the save.
- [x] 3.6 Move the tests of the replaced screen, and say in the commit which rule no longer exists.
- [x] 3.7 Fold the lines about a look behind the notes, so that the Save button stays whole at 800 by 600.
- [x] 3.8 Compare what the file would have before a look and after it, and give each difference a line with its true reason.
- [x] 3.9 Keep one choice for each group of settings, with one switch on every card that has it and "some" for an app with several groups.
- [x] 3.10 Keep the line about a loss in sight at 800 by 600.
- [x] 3.11 Name each lost piece of settings also when its app is there as another one, with one rule for the look and the save.
- [x] 3.12 Let a press for all that a left-out app became replace the older choice for that app.

## 4. Proof

- [x] 4.1 Run `npm run openspec:validate`, the type check, the linter and the unit tests of sections 1 to 3.
- [x] 4.2 Run the end-to-end tests of Save.
- [x] 4.3 Look at the screen at 800 by 600 and 1152 by 752, dark and light, with 0, 1, 100 and 400 apps, with long names, with reduced motion and by keyboard alone.
- [ ] 4.4 Check a save with something left out against the released engine on Windows and Linux.

## 5. Archive order

- [ ] 5.1 Archive this change after `improve-capture-progress-feedback` and `add-post-capture-cloud-invitation`. The stages and the invitation keep their rules; "starts capture" now means that the screen opens.
