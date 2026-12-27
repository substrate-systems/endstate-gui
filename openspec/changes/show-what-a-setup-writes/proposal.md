## Why

A person agrees to a setup on the preview screen, so that screen has to show what the run does. A setup can hold more than apps and their settings: it can write files that belong to no app, take a package from another source than the standard one, and name places on a network to check.

The engine now reports all of this before a run, for every row of the setup, and says of each row whether the run brings it. This change shows that answer to the person and passes only their choices back.

## What Changes

- Build the setup screen from one answer of the engine and the ticks of the person. A row that the person left out keeps its place with an empty box.
- Show the source of a package under the name of the app, when it is not the standard one or when another package manager than usual brings it. An app of another source starts unticked.
- Show the package behind a name in full, when the name of an app is not its package, and the version that the setup asks for.
- Give an app that the setup looks for on a network a box that starts unticked, and show the place.
- Bind each tick to what the row said. Only the person changes it, or a row that became another one.
- Give a look, a run, a second try and "Verify setup" the same lists of apps and settings, from one function, also when everything is ticked.
- Start a run only when the screen shows the answer to its lists. When the ticks changed, "Apply changes" looks first, and waits when the answer says something new.
- Bind each look and each run to the setup file on screen. When the file changed, nothing runs and the screen offers a new look.
- Give the apps that share an id one box, because the engine takes every app with the given id. Each keeps its own name, source and version.
- Say so when the engine takes no choice of apps from a setup because of an id in it, and name the apps with such an id. Such a setup runs only as a whole.
- Give settings that cannot work no box, and say why.
- Preview and run a restore only for what the person chose. The first look restores nothing.
- Add the group "Files this setup writes itself" to the settings part of a setup. It lists every place that belongs to no app's settings, the Home Manager configuration, and the places on a network that the check after the setup looks at. One box stands for the whole group, because the engine takes all of it or none. The box starts unticked.
- Say what Undo does not bring back: on its row, and in the sentence below the choice while the run includes it.
- Say on a row when a file comes from outside the setup, when a row contacts another computer, and where the programs of a Home Manager configuration come from.
- Show every text of a setup in full.
- Show the engine's warnings about parts that the setup cannot bring.
- Name the Home Manager configuration in the result of a run and in its check, and say before an undo that it does not bring back what Home Manager replaced.
- Name the limits of what the screen can show, which no text of the app may deny.
- Add the exception for these places to `docs/ux-guardrails.md`, which otherwise keeps file paths out of the default screens.

## Capabilities

### New Capabilities

- `setup-writes-disclosure`: what a person sees of a setup before it writes, installs or checks something, and how their choices reach the engine.

### Modified Capabilities

None. Four open changes describe the same screens and events. Task 7.1 lists the lines that the last of them to be archived has to bring together.

## Impact

- GUI: `src/App.tsx`, `src/components/app/intent/setup-flow.tsx` and the components around it, and the functions behind the setup screens in `src/lib`: `setup-look.ts` (the screen), `setup-rows.ts`, `setup-choices.ts`, `setup-settings.ts`, `setup-scope.ts`, `restore-entries.ts`, `undo-sentence.ts`, `setup-text.ts`. `src/lib/profile-app-provenance.ts` is gone. Also `docs/ux-guardrails.md` and `docs/ux-language.md`.
- Engine: this needs the release that has `--show-left-out` in the flags of `plan` and `apply` and `--expect-manifest-hash` in those of `apply`, and that reports `features.restoreFilter.manifestEntries`. With an older engine the GUI sets nothing up and asks for an update. The engine repository holds the contract, in `docs/contracts/cli-json-contract.md` and `docs/contracts/gui-integration-contract.md`.
- A setup that a person saved with Endstate asks for no new tick and shows no new warning, except for an app from another source than the standard one. That app starts unticked in an own save too, and so does a saved Home Manager configuration. The lines "Package: " and "Version: " are new on its rows, where the name of an app is not its package and where the setup asks for a version.
