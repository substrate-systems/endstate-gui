## 1. Answers of the engine

- [x] 1.1 Parse the answer of `install-updates`, and refuse a preview that cannot say how often the system asks (`src/lib/update-answer.ts`).
- [x] 1.2 Keep each row of `updates` as it came, and read its new field `name`.
- [x] 1.3 Read the events of a run: the statuses, and `waiting` with `for` `permission`.
- [x] 1.4 Write the file for `--from`, and create the file that stops a run.
- [x] 1.5 Run the dry run, the run and a repeated run, and look again afterwards.

## 2. Screens

- [x] 2.1 "Update N apps", "Pick several", the ticks in the list, and the button on the card.
- [x] 2.2 The question before the run.
- [x] 2.3 The run as icons and as a list, the question of the system, and "Stop".
- [x] 2.4 The result with "Ask again", "Try again" and "Update them now".
- [x] 2.5 The door of the start screen while apps are updated.
- [x] 2.6 Keyboard order, names for screen readers and reduced motion.

## 3. Words and proof

- [x] 3.1 `docs/ux-language.md`: the words of these screens.
- [x] 3.2 The fake engine answers `install-updates` in the shapes of the contract.
- [x] 3.3 Unit and component tests, and one end-to-end test with the fake engine.
- [x] 3.4 The screens in a browser at 800x600 and 1152x752, in both themes.

## 4. Words that hold in every state

- [x] 4.1 "Updated" only for a new version that is there. A restart has its own group, its own number and its own words, also after the result.
- [x] 4.2 One table with words for each `reason` of the contract, for the question before the run and the result.
- [x] 4.3 The last word of the person counts: a "no" without an answer, a stop that comes early or does not reach the engine, and a press after Escape.
- [x] 4.4 Lines during the run that hold until the app ends.
- [x] 4.5 An update that nobody can start: named, and left out of each number and button for updates.
- [x] 4.6 Generated runs that hold each state to these rules (`src/lib/update-rules.test.ts`).

## 5. What the app knows from earlier runs

- [x] 5.1 The restarts that are due, in each look and on the start screen. Section 7 takes them from the engine.
- [x] 5.2 A word about the save for each result (`src/lib/run-save.ts`). The line about the save follows the list below it.
- [x] 5.3 All apps that the button for all updates leaves out can be reached beside it.
- [x] 5.4 A word for the end of an app that the GUI does not know moves the run on.
- [x] 5.5 Two rows for one app are one app in each number and in the list for the engine.
- [x] 5.6 A new look after a preview that saw another computer.
- [x] 5.7 The table of all sentences about a save, a restart or a number, and generated walks through both screens that hold them to it (`src/components/app/manage/true-sentences.test.tsx`).

## 6. The result as a record

- [x] 6.1 The result is in the past tense and uses only the answers of the run. No look changes a row, a number or the line about the save.
- [x] 6.2 Words of its own for each `reason` in the result. The sentence of the engine stands in the preview, except for `app_open`, and in the result only for a reason that the GUI does not know.
- [x] 6.3 Without a word of the engine about the save, nobody knows what it has.
- [x] 6.4 The walks let other programs update apps during a run and while its result is open, and have "Keep it up to date" switched on in a part of them.
- [x] 6.5 `docs/ux-language.md` says which computers and screens the table covers.

## 7. The answers of the finished engine

- [x] 7.1 `restartDue` and `interrupted` of `scan`. The GUI has no memory of restarts any more.
- [x] 7.2 An app that waits for a restart has no button and is in no number of updates, and a newer version of it is only shown. "May need a restart" with `start_time_unknown`.
- [x] 7.3 `inSave` of each row gives the word about the save, and `save.reason` the reason of a save that failed.
- [x] 7.4 `rebootRequired` in the event of an app, so a lost answer does not hide a restart.
- [x] 7.5 The group "Also changed" for `alsoChanged`, and the row of an update that reported an error after its work.
- [x] 7.6 The line about an update that was cut off, with a button to hide it.
- [x] 7.7 The samples of the finished engine as fixtures. The stand-in has the same fields and words, and shows the same screens for the same runs.
- [x] 7.8 The screens in a browser at 800x600 and 1152x752, in both themes.

## 8. The screen follows the words of the engine

- [x] 8.1 `installer_closed` has its own words, with the version and "Try again", also when only the event arrived.
- [x] 8.2 `newVersionPresent` is the only sign of a new version without `updated`. No text of a version is compared.
- [x] 8.3 `version_not_read` and `closed_or_not_allowed` have their own words.
- [x] 8.4 A test over every pair of `status` and `reason`, and over words that the GUI does not know (`src/lib/update-rules.test.ts`).
- [x] 8.5 The group "Also saved". An app stands in one group only.
- [x] 8.6 One sentence for an installer that does not end, on the overview too, and in the past tense in a record. A wait names the app and the time.
- [x] 8.7 Samples with closed installers and with `newVersionPresent`, in the stand-in and in the walks.
