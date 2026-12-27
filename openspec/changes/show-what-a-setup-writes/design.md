## Context

A person agrees to a setup on one screen, and the engine then acts on lists that the GUI sends. The agreement holds only when the screen, the choices and the lists speak of the same things. A screen that puts an answer for the whole setup together with answers for parts of it does not hold: the two differ, and the screen then shows something that no run does.

## Goals / Non-Goals

**Goals:** a run takes what the screen showed and the person approved, and no more. A person who applies their own save has nothing new to tick, except an app from another source than the standard one and a saved Home Manager configuration.

**Non-Goals:** new screens, and a judgement on what a setup contains.

## Decisions

1. **The screen is a function of one answer and the ticks.** `setupScreen(look, choices)` in `src/lib/setup-look.ts` gives everything that the screen shows. With `--show-left-out` the engine sends every row of the setup and says in `selected` which of them the run brings. The GUI keeps no row and no reason of an older answer. `setup-flow.tsx` only shows the result, so other screens can use the same functions.
2. **The engine marks its own rows.** A row that is there for settings alone has `standsFor` with the module. The GUI does not read the setup file, and does not guess from the look of a row.
3. **A tick is the person's.** `src/lib/setup-choices.ts` stores each tick with what the row said. A row that became another one starts again. A "no" stays, because it can only leave something out. The ticks of settings are kept by module and count again when their app does.
4. **One function for the lists of the engine.** `src/lib/setup-scope.ts` gives `--only` and `--restore-filter` to the look, the run, a second try and `verify`. The word for the setup's own part brings all of it, also next to `--only`.
5. **One look before a run with new lists.** `lookBeforeRun` compares what the screen says before and after. Without a difference the run starts. With one, the screen shows the new answer, whose lists are those of the ticks on screen, so the next press starts the run.
6. **The hash binds the run to the file.** Each look and each run has `--expect-manifest-hash` with the hash from `plan`. The engine refuses another file, so the time between a look and a run needs no other care.
7. **A box is a promise.** Settings that cannot work have no box and give the reason. `src/lib/setup-settings.ts` decides this from the rows of the answer, and also that settings wait for an app which is not ticked.
8. **One function for the sentence about Undo.** `src/lib/undo-sentence.ts` reads every row that the run restores, and the Home Manager row.
9. **A wrong shape is an error.** The GUI refuses an answer that it cannot read, also a row without `selected`. Otherwise a row could be missing on the screen and still run.
10. **No second path for an older engine.** The app and the engine ship together. With an older engine a setup shows one sentence and runs nothing.

`--only` stays away in two cases. The setup has an id that `--only` cannot name; then it runs only as a whole. Or it has no app and no settings to list, such as a setup of only its own files.

## Risks / Trade-offs

- **An app that waits for its package manager** shows its package only when the engine knows it. When it becomes known, that is no change for the person.
- **The engine does not say which app a Linux package gives settings to.** The settings then keep their tick when the person unticks the app, and the look before the run says "Not in this run".
- **The setup's own part cannot run alone beside apps that are all left out.** The engine needs an app or settings in `--only`, and `restore` takes no hash. With every app and every setting unticked, the button is off.

The requirement "The app claims no more than it can show" names the limits that no text of the app may deny.
