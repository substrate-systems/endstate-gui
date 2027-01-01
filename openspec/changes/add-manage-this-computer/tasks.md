## 1. Answers of the engine

- [x] 1.1 Parse the answers of `scan` and `updates` and refuse a shape outside the contract (`src/lib/manage-answer.ts`).
- [x] 1.2 Join them into one row for each app, with the counts, the groups and the headings (`src/lib/manage-model.ts`).
- [x] 1.3 Read the event `waiting` (`src/lib/streaming-events.ts`).
- [x] 1.4 Run the two commands, one after the other, and start the look for updates again when another command stopped it (`src/lib/use-manage-look.ts`).
- [x] 1.5 Keep the number of the last check (`src/lib/last-update-check.ts`).

## 2. Start screen

- [x] 2.1 Add the third door with its colour, its number, and the rule for an engine without `scan`.
- [x] 2.2 Give the daily check and the upload a line each (`src/lib/schedule-notices.ts`), and remove the chip.

## 3. Manage this computer

- [x] 3.1 The bar, the heading, the search, the icons, the list, the counts and "More below".
- [x] 3.2 The card of an app.
- [x] 3.3 The states without a save, with a failed scan, with a failed source and with nothing found.
- [x] 3.4 "Check once a day", with the existing settings of the daily check.
- [x] 3.5 Keyboard order, names for screen readers and reduced motion.

- [x] 3.6 One function decides what is known (`src/lib/manage-known.ts`), held against generated answers.
- [x] 3.7 A look ends with the state of the computer that it saw (`src/lib/computer-state.ts`).

## 4. Words and specs

- [x] 4.1 `docs/ux-language.md`: the words of the screen, and the lines below the doors in place of the chip.
- [x] 4.2 The fake engine answers `scan` and `updates` in the shapes of the contract.

## 5. Proof

- [x] 5.1 Unit and component tests for the parts above, and one end-to-end test with the fake engine.
- [x] 5.2 The screens in a browser at 800x600 and 1152x752, in both themes, with 0, 1 and several hundred apps.

## 6. When this change is archived

- `flow-selector-entry` still names two flows in its Purpose. Change it to three doors.
- `continuous-protection-ui` is open and has the words of the daily check in "The start screen says what the daily check found". The change that is archived later MUST keep the lines below the doors.
- Confirm the shapes of `scan` against the released contract of the engine.
