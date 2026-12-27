Section 6 holds the runs that prove these tasks.

## 1. Where a package comes from

- [x] 1.1 Read `otherSource` from the rows of a preview and show it as "Source: …" under the name of the app.
- [x] 1.2 Start such an app unticked, and keep only the person's own ticks, so that a new preview or another match gives the first tick again.
- [x] 1.3 Give such an app a box also when it waits for the one-time setup, and leave it out of a run until it is ticked.
- [x] 1.4 Start no run without a chosen app.
- [x] 1.5 Give the rows that share an id one box, and show the name, the source and the version of each. Match rows and pass ids exactly as the setup has them.
- [x] 1.6 Keep one row for each of these apps in the result of a run and in its check.
- [x] 1.7 Show one message for a setup in which an id is empty, holds a comma or has a space at its start or end, and run such a setup only as a whole.
- [x] 1.8 Name the apps with such an id in the message, three at most.
- [x] 1.9 Show the names of package managers that people know, the source of an app that another package manager than usual brings, and after a run the source of apps that have one name.
- [x] 1.10 Show the whole package of an app whose name is not its package, and the version that the setup asks for.
- [x] 1.11 Give an app with a place on a network a box that starts unticked, and show the place.
- [x] 1.12 Build the rows from the answer of the engine (`src/lib/setup-rows.ts`). Tell a row that is no app by the `kind` that the GUI sets.
- [x] 1.13 Bind a tick to what the row said, and say when the setup changed (`src/lib/setup-choices.ts`).
- [x] 1.14 Build `--only` and `--restore-filter` for the look, the run, a second try and `verify` in one function (`src/lib/setup-scope.ts`).
- [x] 1.15 Take from the engine's mark `standsFor` which rows are there for settings alone, and remove the reading of the setup file for it (`src/lib/profile-app-provenance.ts`).
- [x] 1.16 Build the screen from one answer with `--show-left-out` and the ticks (`src/lib/setup-look.ts`), and remove what put two answers together.
- [x] 1.17 Look again before a run when its lists are not those of the last look, and wait when the answer says something else than the screen. Pass the hash of the setup file with each look and each run.
- [x] 1.18 Tests: `src/App.setup-lists.test.tsx`, `src/lib/setup-look.test.ts`, `src/lib/setup-rows-and-lists.test.ts`, which makes many answers and checks that each entry has a row and each id in `--only` has a ticked box, `src/components/app/intent/setup-flow-shown-only.test.tsx`, `src/lib/setup-rows.test.ts`, `src/lib/setup-choices.test.ts`, `src/lib/setup-scope.test.ts`, `src/components/app/intent/setup-flow-app-picker.test.tsx`, `src/lib/join-apps.test.ts`, `src/lib/apply-utils.test.ts`, `src/lib/unclear-ids.test.ts`, `src/components/app/intent/setup-run-controls.test.tsx`, `src/App.setup-restore.test.tsx`.

## 2. Preview and restore only what the person chose

- [x] 2.1 Ask for the list with `plan` before the first look, and make that look without a restore.
- [x] 2.2 Pass the chosen parts in `--restore-filter` for a look and for a run.
- [x] 2.3 Give each module of settings in the answer a row, with its box or with the reason that it has none. Keep its tick while its app is left out.
- [x] 2.4 Read the engine's word from `features.restoreFilter.manifestEntries`. Without it, or without the flags of 1.16 and 1.17, run nothing and ask for an update.
- [x] 2.5 Leave a module whose id holds a comma out of the filter.
- [x] 2.6 Tests: `src/App.setup-restore.test.tsx`, `src/lib/setup-settings.test.ts`, and the `setup-flow-*.test.tsx` files that show a choice of settings.
- [x] 2.7 Mocked engine for the end-to-end tests: the capability, the answer of `plan`, and a filter that limits the restore.

## 3. Files that a setup writes itself

- [x] 3.1 Show the group with every row that has no `module`, one box, and a plain line where a place alone does not say enough.
- [x] 3.2 Pass the engine's word in the filter only with the tick.
- [x] 3.3 Show a place, a pattern and a value in full, and say when a file comes from outside the setup or a row contacts another computer. Say on a row when the run does not bring it.
- [x] 3.4 Add the exception to `docs/ux-guardrails.md`.
- [x] 3.5 Say on a row that Undo does not bring back what it replaces, put such rows first, and change the sentence below the choice while the run includes one, also when it belongs to the settings of an app (`src/lib/undo-sentence.ts`).
- [x] 3.6 Show the count of the group, and that of the places on a network apart.
- [x] 3.7 Tests: `src/components/app/intent/setup-flow-own-files.test.tsx`, `src/components/app/overview/components/restore-intent-toggle.test.tsx`, `src/lib/undo-sentence.test.ts`, `src/lib/restore-entries.test.ts`, `src/lib/setup-text.test.ts`.

## 4. Checks of places on a network

- [x] 4.1 Read `networkPaths` from `plan` and show each place as a row in the group, also when the setup writes no files itself.
- [x] 4.2 Treat it as a part that needs the tick, in the filter of the preview, of the run and of `verify`.
- [x] 4.3 Tests: `src/App.setup-restore.test.tsx`, `src/components/app/intent/setup-flow-own-files.test.tsx`, `src/lib/setup-settings.test.ts`.

## 5. Home Manager in the result and before an undo

- [x] 5.1 Let the item `home-manager` through the event parser with any status, and give each status of the engine a label and a plain sentence (`src/lib/home-manager-item.ts`).
- [x] 5.2 Take the outcome from `homeManager` in the result when an event is missing. Count the row neither as an app nor as a setting.
- [x] 5.3 Use the same name and reasons in the result of "Verify setup".
- [x] 5.4 Say before an undo that it does not bring back what Home Manager replaced, from the result on screen or from the engine's history.
- [x] 5.5 Tests: `src/lib/home-manager-item.test.ts`, `src/lib/streaming-events.test.ts`, `src/lib/undo-outlook.test.ts`, `src/App.setup-restore.test.tsx`, and the tests of `setup-flow` and `setup-run-controls`.
- [ ] 5.6 Decide with the new Set up screens how the result names a restored Windows setting. A Windows setting that a setup writes itself still reads "Setting" there.

## 6. Proof

- [x] 6.1 Run `npm run openspec:validate`, the type check and the linter.
- [x] 6.2 Run the unit tests of sections 1 to 5, and then the whole unit suite.
- [x] 6.3 Run the end-to-end tests `config-generations`, `windows-settings-restore`, `restore-activity-rows`, `capture-artifact-flow`, `settings-bundle`, `setup-destination-choices` and `collapsed-status-strip`.
- [x] 6.4 Check with the real engine, in an isolated home on Linux and with every run as a dry run: the list, a preview and a run with and without the tick, and "Verify setup" after a run of apps only, after one with settings, and after one with the tick.
- [x] 6.5 Record the answers of that engine to the lists of eleven invented setups (`scripts/record-engine-answers.mjs`), and compare the fake engine of the tests with them (`src/test/fake-setup-engine.test.ts`).
- [ ] 6.6 Check a real run and the engine of Windows with the release. For a setup with `networkPaths`, the engine contacts these places only after the run with the tick.
- [x] 6.7 Look at the app list, with two apps that share an id, and the group in dark and light, at a narrow width and with long places. Look at the result of a run with both, and at its check and its undo. Look at a setup that changed after a failed run, and at settings that Home Manager places.
- [ ] 6.8 Point the GUI to the engine release that has `--show-left-out` in `commands.plan.flags` and `--expect-manifest-hash` in `commands.apply.flags`. Until then the specs in `e2e/real-engine` that open a setup cannot pass. Record all engine answers again then, because its catalogue restores settings for other apps.

## 7. Archive order

- [ ] 7.1 Bring these lines of the open changes together with this one. The change that is archived later MUST carry both.
  - `apply-subset-picker`: "defaulting to checked" does not hold for an app of another source or with a place on a network, such an app has a box also when the plan skips it, apps that share an id have one box, and `--only` goes also when every app is ticked.
  - `clarify-setup-import-and-settings`: a look with settings has the filter for what the person chose, and does not run when nothing is chosen.
  - `improve-capture-progress-feedback`: the parser rejects an item with an unknown status, except the item `home-manager`, whose row says that the status is not known.
  - `describe-cross-os-setup`: `restoreEntries` is one more place where the engine speaks of settings, and settings that cannot come have no box.
