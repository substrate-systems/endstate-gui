# Endstate UX–Engine Contract

This document defines the binding contract between:
- User Experience (GUI)
- Engine behavior
- CLI capabilities

Its purpose is to ensure Endstate remains coherent, inspectable,
and predictable across interfaces.

If GUI and CLI behavior diverge, the system is broken.

---

## Fundamental Rule

Every GUI action must map to:
- a deterministic engine operation
- a reproducible CLI command
- a visible artifact

No exceptions.

---

## Concept: Profile (Setup)

### UX
- A “setup” the user creates and names
- Shown as a tangible item
- Has a clear storage location

### Engine
- Declarative plan file
- Optional hydration bundle
- Explicit restore steps only

### CLI

~~~bash
endstate capture --profile "My Setup"
endstate apply --profile "My Setup"
~~~

---

## Concept: Profile Location

### UX
- Clearly displayed
- Openable
- Copyable path

### Engine
Profiles are stored under:

Documents/Endstate/Profiles

### CLI

~~~bash
endstate profiles list
endstate profiles path "My Setup"
~~~

---

## Concept: “Keep Settings”

### UX
- Per-app toggle
- Disabled by default
- Framed as optional

### Engine
- restore.enabled: true
- Explicit restore steps only
- No implicit capture

### CLI

~~~bash
endstate capture --include-config vscode,git
~~~

No flag means install-only.

---

## Concept: Advanced Mode

### UX
- Optional toggle
- Sticky preference
- Reveals technical details only

### Engine
- No effect
- No behavior change

### CLI
Not applicable.

Advanced Mode reveals information only.  
It never unlocks unsafe behavior.

---

## Concept: Unsupported / Blocked Apps

### UX
- Not offered
- Or shown as “Not supported”

### Engine
- Hard exclusion list
- Validation prevents restore steps

### CLI

~~~bash
endstate validate profile
~~~

Blocked behavior cannot be overridden.

---

## Concept: Re-run Safety

### UX
- Calm messaging
- No warnings for repeat runs

### Engine
- Idempotent operations
- Backup-before-restore
- Deterministic ordering

### CLI

~~~bash
endstate apply --profile "My Setup"
endstate verify --profile "My Setup"
~~~

---

## Error Semantics Contract

Errors occur only when:
- an app installation fails
- an explicit restore step fails
- verification fails

Absence of configuration is not an error.

---

## Capture Artifact Contract (INV-CAPTURE)

### Invariants

1. **Success implies artifact exists and is valid.**
   If capture returns `success:true`, then `outputPath` MUST exist and contain a valid manifest payload (not `{}`).

2. **CLI missing is a hard failure.**
   If the provisioning CLI entrypoint is missing, capture MUST return `success:false` with structured error code `ENGINE_CLI_NOT_FOUND`.

3. **No artifact on failure.**
   If capture fails, no manifest artifact is emitted and no `outputPath` is claimed.

### Failure Mode Table

| Error Code | Cause | GUI Behavior |
|------------|-------|--------------|
| `ENGINE_CLI_NOT_FOUND` | Provisioning CLI not found at configured path | Show actionable toast: use `error.hint` if present, else "Engine CLI not found. Configure Engine path in Settings." |
| `MANIFEST_WRITE_FAILED` | Capture succeeded but file write failed | Show `error.message` verbatim |
| `CAPTURE_FAILED` | Generic capture failure | Show `error.message` verbatim |
| (no error code) | Unknown failure | Show "Capture failed" |

### GUI Enforcement

- GUI MUST NOT persist draft content if capture returned `success:false`
- GUI MUST NOT persist draft content if manifest payload is empty (`{}`)
- GUI MUST surface `ENGINE_CLI_NOT_FOUND` with actionable hint mentioning Settings

### CLI Path Resolution

Engine script path resolution order (for script mode):
1. User-configured path (if exists)
2. `<repoRoot>\bin\endstate.ps1` (preferred)
3. `<repoRoot>\bin\endstate.cmd` (fallback)
4. Legacy `<repoRoot>\endstate.ps1` (migration only)

---

## Rules of the Engine That the App Depends On

The canonical text is in the engine repository, in `docs/contracts/`. This list
names the rules that a screen depends on, so that a change there is made here too.

### Options

- The engine refuses an option that it does not know, with `MANIFEST_VALIDATION_ERROR`,
  and changes nothing. It also refuses `--only`, `--exclude` and `--restore-filter`
  where the command does not limit itself by them, `--dry-run` for a command that
  writes and has no dry run (`capture`, `import`, `bootstrap`, `backup`, `account`,
  `schedule`), and `--target` everywhere except in `plan`.
- An older engine ignores what it does not know, and does more than the person
  asked for. So before the app sends an option that an engine can lack, it looks
  for it in `commands.<command>.flags` of `capabilities`.
- With `features.previewNetworkPaths`, `apply --dry-run --show-left-out` says all
  that `plan` says of a setup. The app then opens a save with that one command,
  without a list and without `--enable-restore`. An older engine gets `plan` first.
- `updates` sends an `updates` event for each package manager that has answered,
  with the rows of the answer and with the names of those that still look. The
  app shows these rows at once and can give them to `install-updates`. The answer
  replaces them. Without these events the app waits for the answer.
- A value from a setup or a save reaches an option only through a function that
  refuses a comma or an option in it: `buildOnlyFlagValue`, `buildRestoreFilterValue`
  and `isModuleId`.
- The app takes the version of the engine from `cliVersion` in `capabilities`.
  It never reads the line that `endstate --version` prints.

### Warnings

- A warning is `{code, message, driver?, source?, ref?, moduleId?, terminalHint?}`.
- `terminalHint` names an option for a person at a terminal. No screen shows it.
  The app offers the same choice in its own way, or says what to do instead.
- A `remediation` can be a command for a terminal too. Such a text is no advice
  on a screen. `adviceText`, `adviceBeforeCommand` and `withoutCommands` in
  `src/lib/setup-text.ts` keep it off, for errors and for the details of a note.
- Where the advice is only a command, the app names its own step: to set up
  again after `ROLLBACK_FAILED`, and to choose another save after `SAVE_NOT_KEPT`.

### Settings of a setup

| The engine says | The app does |
|-----------------|--------------|
| `restoreEntries[].displayName` beside `module` | Shows this name. It comes from the catalogue of the engine |
| `module` without `displayName` | Makes the name from the ID. The engine is an older one |
| `claimedModule` | Calls them unknown settings, gives them no tick, and says what the setup calls them. Files for it that wait for the first start of their app are not counted with those that a run writes |
| `configResolutions[].folderChoices[]` | Asks which saved version goes where, only when there is a choice, and sends the `restoreTarget` of the answer as it is |
| `folderVersion` | Says of which version the settings are and of which the folder, and that some options may not carry over |
| `installedWithoutFolder` with `installedVersion` | Says that this version has no folder yet, and to start the app once, also when the settings came |
| `unfilledFolders[]` | Names each folder that got nothing, also when the run is `complete` |
| `savedVersions[]` | Only with it the app says that the save has several versions |
| `restored_before_first_start` | Says that the first start of an app can replace files that this setup writes, and to set up again after it |
| `app_migration_pending` on a row of `settings[]` | Says the same as for `first_start_needed`, and leaves out the warning with this code, because the line of the settings says it |
| `first_start_needed`, `app_not_in_setup`, `other_version_chosen`, `only_another_folder_fits` | Has words of its own for each (`ux-language.md`, “Settings compatibility”) |
| None of these fields | Says nothing about versions and folders. The engine is an older one |
| `restore-item` with `skipped_missing_source`, or with a `reason` that says it | Says that the save does not have the file |
| `restore-item` with `failed` and the `reason` `restore_failed` | Says that Endstate could not write the file, and shows the `message` in the details. The engine has no code for the cause |

### Texts of the engine

The app learns nothing from the words of a `message`, a `remediation` or a
`terminalHint`. No statement and no choice of a screen depends on them, because
the engine can word them in another way at any time. What a screen says comes
from codes, states and fields. It can show a text of the engine, and it can
leave out one that names a command.

A true sentence of the engine is never replaced by one that says less. So a
screen has words of the app for a code only when it has some that say as much: for
a warning in `src/lib/engine-warnings.ts`, and for the reason of an app or of
settings in `src/lib/setup-reasons.ts`. In two cases the `message` stands on the
line instead:

- The app has no words for the code.
- The engine uses the code for more than one cause. `src/lib/engine-sentence.ts`
  lists these codes, such as `restore_failed`. A code is there only when the
  `message` says more than the words of the app. Those stand when the engine sent
  no `message`, or one that says no more than the code.

`engineSentence` cleans the `message` first: it takes out the IDs of modules, the
sentences for a terminal, and the folder of a file that Endstate made for itself.
Every other path, and the place of a network share, stands in full. A
code without words and without a `message` gets "Endstate gave no reason." No
screen then says to update the app. The `message` of an `error` stays as it is.

One thing never has two numbers on a screen. The engine counts packages and
entries of the save, and the app counts apps, files and folders. So a sentence
of the engine with a number of something that the screen counts itself gets words
of the app without one: always for settings that no app is known for
(`restore_entries_not_selected`, `only_settings_left_out`), and for the one-time
setup when the two numbers differ (`withoutCounts` in `src/lib/setup-text.ts`).

`scripts/engine-codes.mjs` reads the codes from the source of an engine, with the
sentences that it sends with each. `src/test/engine-codes.json` is its list for the
tests, with the version of that engine. `src/test/engine-codes-read.json` has, for
each code that has words of the app, the sentences that somebody held beside those
words. `src/lib/engine-codes.test.ts` fails when the two lists differ in one
sentence of such a code: a new one, a changed one or one that went. It fails too
when the list is older than `ENGINE_VERSION`, so a new engine needs a new list.
Nobody keeps a list of the places with words. `src/test/worded-codes.ts` searches
the source of the app for them, so a new table counts from its first line.

It does not hold these:

- A code without words of the app: the sentence of the engine stands on the screen.
- A sentence that the engine takes from a variable: the list has the name of the
  variable, and a change inside of it is not noticed.
- A code whose sentence the list has from one place, when the engine makes another
  one where the script cannot read it: in a function that gets the code from its
  caller, or in a part that such a function puts around the sentence. The frame “is
  held at version …” of `pinned_version_kept` and `pinned_version_dropped` is one.
  The script reads `return "code", sentenceOf(…)` as the call, and not what the
  function gives back.
- A code for which the script finds no sentence at all. When a new engine sends one
  that the script can read, the test fails. Look in the source of a new engine for
  a sentence that it cannot read.

These codes have words of the app, and the list has no sentence for them:

<!-- codes without a sentence -->
The engine sends the code alone, or its sentence stands where the script does not
find it:

`account_bound`, `already_current`, `app_open`, `broken`,
`build_not_supported`,
`choose_in_system_settings`, `choose_playback_device`, `closed_or_not_allowed`,
`command_failed`, `computer_unknown`, `conflicting_handlers`,
`duplicate_settings`, `endstate_itself`, `eval_failed`, `file_names_other_system`,
`handler_overridden`, `handler_unavailable`, `held_by_package_manager`, `held_in_save`, `insecure`,
`kept`, `list_not_refreshed`, `needs_app_permission`,
`installer_closed`, `installer_running`, `invalid_setting`,
`inventory_incomplete`, `lock_unavailable`, `needs_answer`, `network`,
`new_version_unknown`, `no_restore`, `not_available`, `not_installed`, `not_readable`, `not_started`, `not_supported`, `older_save`,
`other_computer`, `other_system`, `package_manager_itself`,
`playback_discovery_failed`, `playback_unavailable`, `reboot_required`,
`remote_failed`, `required_file_missing`, `restore_disabled`, `saves_damaged`,
`saves_newer`, `setting_write_failed`, `settings_file_moved`,
`settings_linux_variant_missing`, `source_missing`, `stopped`,
`target_changed_since_restore`, `timed_out`, `too_large`, `unavailable`,
`unfree`, `unsafe_location`, `update_by_hand`, `updates_itself`, `user_denied`,
`version_changed`, `version_not_read`, `version_not_supported`, `withheld`

The engine sends the code as a state or a choice, and not as the cause of
something. A code of its own says the cause:

`action_required`, `left_out`, `may_be_left_out`, `nix_user`,
`no_save`, `not_held`, `not_in_profile`, `not_in_shop`, `not_put_back`, `present`,
`put_back`, `rollback_failed`, `rolled_back`, `skip`, `to_install`, `two_copies`,
`waiting_for_app`, `with_endstate`, `would_configure`
<!-- codes without a sentence -->

`src/test/engine-sentences.test.tsx` gives each code, and some that no engine has,
to each place that shows a reason or a warning. To write the list again, to say
that the sentences of a code were read, and to compare the list with an engine:

```bash
node scripts/engine-codes.mjs /path/to/endstate --write
node scripts/engine-codes.mjs --read CODE
ENGINE_TREE=/path/to/endstate npx vitest run src/lib/engine-codes.test.ts
```

`staying[]` of `plan` names each saved file, folder, registry setting and config set
that no run writes on this computer. The app shows the engine's `message` in the
list of the settings. Settings of which nothing comes have no box. Each item can have
`displayName`, which the app shows. Without it the name comes from `moduleId`. After
a run, `staying[]` of `apply` is one line with the same list. The screen of a run that is
done in part says so because of `staying[]` only when something is left to do: not
for `no_place_on_this_system`, `not_saved` and `kept_only`.

When `capabilities` names `extract-settings` with `--dry-run`, its dry run replaces
`staying[]` in “What stays in the save”. The app builds the list, the count and the
folder from `programs[]` and `notWritten[]` of that one answer, and writes with the
same `--also`. The rules that it depends on:

- `--dry-run` writes no file. The app asks when the page before a setup or the result
  is shown. “Install” does not wait for it in the app. The engine lets one run at a time
  use the package managers, so a setup that starts meanwhile can wait there.
- `programs[]` counts settings of an app that this setup would install as ones that
  come. So the app names the settings of an app whose installation failed in `--also`,
  and those of an app that the person has to get alone. They have the `reason`
  `restored` or `waits_for_program`, and the app has its own words for it.
- The command refuses a name in `--also` of which the save has nothing, with
  `MANIFEST_VALIDATION_ERROR`. The app then asks without names and keeps those in `restorable[]`.
- `computer_not_checked` in `warnings[]` is shown, with a button to look again.
- `login` with `nothing_known` is no promise, and no screen shows it as one.
- After a run, settings that it was about and did not write go into `--also` too when
  `restorable[]` has them with `waitsForProgram`. What the person left out does not.
- The app gives the same `--choices` as for the setup.
- **What the engine must bring:** the first engine with `extract-settings` in a release has
  `leftOut` and `waitsForProgram` in `restorable[]`, and `displayName` in `staying[]`.
  `leftOut` is for settings that would come without the choice of the person, and these are
  not in `programs[]`. Settings that stay whatever the person chooses are in `programs[]`,
  such as those of a Windows app whose Linux counterpart the person said no to. The app
  lists them, puts them in the folder and shows only the reason that is not
  `excluded_by_profile`. When `programs[]` has an item with that reason alone, the app does
  not name it and offers no folder.
- `restorable[]` can have settings that the person switched off for this run, because
  `extract-settings` does not know `--restore-filter`. The app uses it only to choose names
  for `--also`, and never says that something in it came.

An engine without `staying[]` names these modules only in the sentence of
`config_not_carried`, so `src/lib/setup-settings.ts` looks for their IDs there. It
looks for no other word. This can go when no supported engine is without the field.

Two texts are not of the engine. When a command ends without an answer, the app
takes from the words of the system whether Endstate is there at all
(`src/lib/engine-exec.ts`). And the app words the errors of its own file work
(`src/lib/import-errors.ts`).

### Saves and the daily run

| The engine says | The app does |
|-----------------|--------------|
| `apps[].inNewestSave` in `scan --manifest` | Says whether the newest save has the change. Without the field it says neither that the save has it nor that it does not, and compares no versions |
| `daily.registered` absent, with `NOT_KNOWN` | Says neither that there is a daily run nor that there is none, and asks again when the person opens the panel |
| `daily.reason` | Has words of its own for each reason, and shows `remedy` unless it is a command |
| `earlier_settings_left_out`, `earlier_settings_kept`, `earlier_settings_unchecked`, `earlier_settings_not_found` | A note about the save. For the first and the third it is the sentence of the engine, because only that names the cause and the files. For the others the sentence stands in the details |
| `MANIFEST_WRITE_FAILED` of `saves` | Says that Endstate could not finish its copy of the save, then the `remediation`, and `detail.error` as the cause. The `message` speaks only of writing, and the engine gives the same code when its own check refuses the new save. The `save.reason` `write_failed` of an update has the same words, without a cause, because that answer has none |
| `left_out_joined` | Shows the sentence of the engine, because it alone names both, and how to leave the app out |
| `excluded_same_app_left_out` | Finds the app by `source` and `ref`, which make its `excludeId`, and gives it the reason of its own in the list of what is not in the file |
| `uncertain_match` | Shows the sentence of the engine. When `source` and `ref` are an app that the person left out, it also says how to leave out the other one |
| `configModules[].reason` `too_large` | Says that a file is too large for Endstate, at the settings of that app |

### What a run leaves alone

| The engine says | The app does |
|-----------------|--------------|
| `restore-item` with the reason `target_collision`, for a file of the setup itself | Never says that Endstate tried to write it, and gives no advice to try again or to use another save. With a warning `restore_entry_beside_module` of the same `target`, it says that the settings of an app come first. Without one, it says that another part of the setup writes to the same place, and that Endstate writes neither |
| `restore_entry_beside_module` | Has the sentence of the engine in the list behind the line of its file. Before a run it is a note, and the line of the setup's own files names the one that stays out, by the `target` of the warning, or says how many do. `terminalHint` stands on no screen |
| The `message` of a file that failed, in a set that the engine did not write | Stands in the list behind the line, for example that a program has the file open. The line itself goes by `reason` alone, and the smaller line below it says “The list says why”. No code says that a file is open or too large, so the line cannot say it |
| `error` of `verify` | Shows `message`, and `remediation` unless it is a command |

---

## Contract Violations (Considered Bugs)

The following are bugs:
- GUI-only behavior
- Silent configuration restore
- Profiles stored outside Documents
- Hidden state not representable via CLI
- Advanced mode changing behavior

---

## Final Intent

Endstate is a transparent system.

Users should always be able to:
- understand what will happen
- predict outcomes
- inspect artifacts
- reproduce behavior

The GUI explains.  
The engine executes.  
The CLI guarantees truth.
