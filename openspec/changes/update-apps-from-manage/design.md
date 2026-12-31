## Context

`updates` gives one row for each app with an update. `install-updates --from <file>` takes these rows back and updates exactly these apps to exactly these versions. With `--dry-run` it answers from the computer alone, without the internet.

On Windows the system asks for permission in a window of its own, by default once for each app. The engine sends the event `waiting` with `for` `permission` before the work that can open such a window. It cannot always tell whether the window comes.

## Goals / Non-Goals

**Goals:** a person starts all updates at once, knows beforehand how often the system asks, sees at each moment what happens, and knows for each app what became of it.

**Non-Goals:** to update an app without a press, to answer for the person, to close an open app, and to choose a version.

## Decisions

### 1. The run starts with a second press where the person has something to answer

"Update N apps" runs the dry run. It opens a question when there is something to decide on: the system will ask more than once, an app stays as it is, or the engine has a word about an app. "Update N apps" on that page starts the run. With nothing to answer, the page would only ask again what the person just said, so the run starts with the first press. The dry run answers from the computer, so the question opens at once.

`docs/ux-guardrails.md` asks for an explicit command before the computer changes. "Update N apps" is that command. Nothing runs by a preview alone, and a question opens first whenever there is one to answer. This holds for updates only. It is no precedent for a setup, whose first run always follows a plan on the screen.

"Look again" on the question is a new dry run, and it never starts a run. After a dry run that failed, "Try again" is a new press to update: the question opens, or the run starts when there is nothing to answer.

### 2. The app hands back the rows that it got

`parseUpdates` keeps each row of the engine as it came, with the fields that the GUI does not know. The file for `--from` has these rows. The GUI never writes a version or a reference of its own.

- The file and the stop file are in the capture cache folder, which the app empties when it starts. Each command has files of its own, and they go away when it ends.
- "Ask again" writes a new file with only the rows of its apps. `--only` would need the references on the command line, and a reference can have a comma.

### 3. Which apps are in a run

All rows without `held`, `neededByEndstate` and `reason` that do not wait for a restart, or the ones of them that a person picked. A person can pick any app, except one that Endstate has only seen and one that is gone. Updating is the only thing that the screen does with several apps, so the button counts only the picked apps with such an update, and the line says how many these are.

### 4. The numbers and what they mean

| Number | From |
|--------|------|
| "Update 12 apps" before the list | the rows of `updates` without `held`, `neededByEndstate` and `reason` that do not wait for a restart, or the picked ones |
| The button and the title of the question | the rows of the dry run with `to_update` |
| How often the system asks | the entries of `permission.asks`. "usually" when one of them has `certain` `false` |
| "3 left" during the run | the apps without a final event |
| The result | the rows of the answer. The events only for an app without a row, see decision 8 |

A repeated run gives new rows for its apps. They replace the old ones, so the result counts each app once.

### 5. A question of the system

- The event has the number of the ask and its apps. Whether the window is certain is in `asks[].certain` of the preview.
- The card below the apps has the name of the app and says "Updating. Windows may ask for your yes". It stands out, because the window can be behind another one, but not as a warning: the person can have said yes already, and no event says so.
- The title does not become "Waiting for your answer". The event comes before the work on the app, and the window can open minutes later, so nobody knows that the run waits now.
- The question stands until the app ends or the next one begins. The status `updating` does not end it.
- The words name Windows on Windows only.

### 6. The result is a record, with a group for each end

The result says what this run did, in the past tense. It is a function of the answers of the run and of its repeats. No look goes into it, so nothing that another program does later can make a row false. The overview is the only place that says how the computer is now, and it uses the newest look.

Before this, a look could correct a row. Each such correction had a case in which it was wrong itself: a newer version by another program, a save by hand, a second installation. A record does not need them.

Apps can stay as they are for several reasons in one run. The groups are "Did not get your yes", "Not updated", "Not known", "Not started", "Needed a restart", "Updated" and "Up to date already". Three of them have a button for the rows with `canRetry`: "Ask again", "Try again" and "Update them now".

The preview shows what the engine wrote about an app, except for `app_open`: there the app says itself that the program is open now, and what happens when it stays open. The record does not, because the engine writes about the moment: "Example Notes is open." There the words for the `reason` come first, and the sentence of the engine stands only for a reason that the GUI does not know. Without both, the row says that it was not clear why, because every other sentence would be a guess.

An app with a `status` that the GUI does not know is "Not known". "Not updated" could be false for it. In an event, such a word can be a step on the way or an end. The GUI takes it for an end, so that the line does not name an app that is done, and says "The update goes on".

"Updated" is the status of the same name without a restart. An app that needed a restart counts on its own. An app with `newVersionPresent` is "Not known": the engine does not call it updated, and a new version was there all the same, the offered one or another.

Two things look alike and are not. A window of the system that got no yes is `cancelled_by_user`. An installer that was closed or stopped is `installer_closed`, after a yes or without a question. Only the engine can tell them apart. Winget gives one code for both when its installer asks by itself, so the engine then says `closed_or_not_allowed`, and the words name both. Only the engine knows that 1.4 and 1.4.0 are one version. So the GUI compares no texts of versions, and each sentence follows from a word of the engine.

`alsoChanged` has apps that the run did not list. A package manager updates them along, an earlier run could not save them, or they updated themselves. The group is called "Also saved", the one thing that all of them share: "changed along with them" would be false for the last two, and "Also changed" could be read as something that Endstate did. An app of a repeat that the list has already stays in its row. The row names the saved version when it is another one.

### 7. A run makes the look old

- The versions and the save change, so `scan` and `updates` start when the run ends, behind the result. While a run is on, no look starts: it would only wait for the package managers.
- A look that the computer has outrun is never shown. So the run keeps the names and the icons of the last look and nothing else: no version, no change, no number, and "In this update" and "Other apps" as the groups of the list.
- A person who goes back to the start screen does not stop the run. The door says that apps are being updated, and has no number of updates.

### 8. When the answer does not come

The run can end without an answer, for example when the engine is stopped. Each app then keeps the word of its last event: a no, a failure, "updated", and with `rebootRequired` a restart. An app without an end is "Not known", also one that did not start: the events cannot prove it. No event says which version is there or what the save has, so an updated app has no version, and the line about the save says that this was not clear. The title says "The update ended without a clear result" when an app is "Not known". The same holds for one app that an answer leaves out.

### 9. The last word of the person

- "Stop" counts from the press on. Before the engine knows of the run, the app does not start it. When the file for the engine cannot be written, the app says so and tries again each second until the run ends.
- Leaving the preview counts too. A preview that comes later does not open, and the next press is a new wish.
- After a no, only a press repeats the app, and only when the engine says that it can be repeated.

### 10. An update that nobody can start

A row of `updates` with a `reason` has no known new version. It has a mark, a group and a number of its own, and no button. A person can pick the app, and no button counts it. The words for each `reason` are in one table in `manage-names.ts`.

### 11. An installer that does not end

After ten minutes the engine names the app whose installer still runs. Every command that needs the package managers then fails with `INSTALLER_RUNNING`, with the app and the time. Only `scan` goes on, and marks its package managers with `installer_running`. The screen shows one sentence for this everywhere, also on the overview when `updates` or `saves refresh` fails with it. It names the window of Windows beside the one of the installer, because the permission can be what the installer waits for. The record of a run has it in the past tense, because the record stays on the screen after the installer ended. It offers no way to stop the installer, because the engine has none.

### 12. What a run leaves behind

A restart that is due is in `restartDue` of each `scan`, also after the GUI was closed. So the GUI has no memory of its own, and the overview and the door follow the newest look. Between the end of a run and that look, the overview says nothing about a restart, and the result of the run does.

`restartDue` has no version. The package manager can offer the update that waits once more, or a newer one, and nobody can tell the two apart. "Version 3.0 waits for a restart of the computer" is true for both: the engine starts neither before the restart.

With `start_time_unknown` the restart can be over. The engine then updates the app, so the app keeps its button, and all words say "may". The start time belongs to the computer, so all rows have the reason or none.

`interrupted` names an update that was cut off. The engine takes the field away when the next update starts. A person who checked the app does not need the line until then, so it can be hidden, and the GUI keeps `source`, `ref` and `since` of the hidden one.

### 13. What the save had

`inSave` of each row says whether the save has the new version. A repeat replaces the rows that it repeated, and each of the others keeps its word. The line about the save follows the rows in the list, so there is no second memory with a life of its own. A repeat can save what the first run could not save. The engine then names the app in `alsoChanged`, and the row that the list has already counts as saved. The save can have a later version than the row. The row then names both. This is the only place that compares two texts of versions, and only to name none of them twice: with two texts for one version, both sentences are still true.

`inSave` `false` has no reason. The person can have left the app out, the app can be new since the save, or the save failed. `save.status` tells the last one from the others, so only a failed save has a reason on the screen and the button "Save this computer".

### 14. The table of sentences

A rule in one place does not show whether each sentence on the screen is true. `src/test/true-sentences.ts` has the sentences about a save, a restart or a number, each with the state in which it is true. `model-computer.ts` is a computer that knows what is true and answers as the engine does. The test walks through both screens, leaves and comes back in each step, and compares every sentence with the table. Other programs update apps at any time, also during a run and while its result is open. The model uses no code of the screens.

Two tests hold the stand-in of the engine to the contract. One compares its fields and words with the samples of the engine. The other shows each run of the samples twice, once with the answer of the sample and once with the answer of the stand-in for the same apps and the same ends, and compares the two screens.

The table covers the computers of the model and no others. `docs/ux-language.md` lists what is not in it.

## Risks / Trade-offs

- **An older engine has no `install-updates`.** Released engines have it from 2.40.0. With an older one, Manage shows the updates and no button. The fake engine follows the contract, and a test holds it to the parser. Another test reads the engine's own samples.
- **The person closes the app during a run.** The engine then runs on or ends without an answer. The next look shows which versions are installed.
