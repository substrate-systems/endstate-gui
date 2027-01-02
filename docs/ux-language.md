# Endstate UX Language & Status Contract

**Status:** Locked  
**Last Updated:** 2026-12-24

This document is the **single source of truth** for status/phase semantics across Endstate GUI and engine. It defines:
- How engine events map to UI labels and colors
- Phase-aware status discrimination rules
- Critical semantic distinctions (MISSING vs FAILED, CANCELLED vs FAILED, etc.)

For the low-level JSONL event schema, see `../endstate/docs/event-contract.md`.

---

## Sentences and stops

A line with more than one sentence ends each of them with a full stop. A line
with one sentence, and a label, has none. `asLine` in `src/lib/setup-text.ts`
does this for lines that are put together at run time. In the setup, the line below
the title and the words beside a switch have no stop at their very end, also after
several sentences: “32 of 73 apps are here. The other 41 are waiting”
(`withoutStop`). A heading that says that
something is ready stands only over something that can start: when nothing is
ticked, it reads “Choose what to set up”.

---

## The Parts That Every Flow Has

These parts are in `src/components/app/board/`. Each flow uses the same one, so the same thing looks and reads the same.

- **The line below the title** has one fact, and at most one small button that acts on it. It is grey. It is amber when
  something went wrong or could not be read, and the words say so too, because colour alone tells nobody.
- **"Left for you"** has a row for each thing that only the person can do: its picture, its name, one sentence, and one
  button. Two rows are in sight. "Show 3 more for you" opens the others.
- **The buttons at the foot cover no question and no answer.** With few apps their icons get smaller, and the names go
  when they have no room. With many apps on a result, their frame gets lower and scrolls. An answer that comes after a
  press gets the focus, and the page scrolls to it by itself, once.
- **A page of a result opens with its heading in sight.** No line below it moves the page, also when it comes late.
- **The counts** below the apps have a mark in front of the number, in the colour of the flow. A full circle is here
  already or can be updated, an outline needs an answer or has changed, a dashed one is for the person to get, and amber
  went wrong. "–" stands for a number that is not known, never 0.
- **The switch in a box** has its name, and below it what it does now.
- **The card of the app at work** has its picture, its name, what happens to it, and a ring that turns. The ring turns
  slowly for a person who asked for less motion, and nothing else moves then.

The history and the settings are at the end of the bar at the top, in this order, on every screen that a person can leave,
except the history itself.
The colours are light or dark as the computer is set, and change with it at once. Endstate has no setting for it.

---

## Canonical UI Labels

### Preview (decision states: “what will happen if you apply?”)
- To install
- Already present
- Skipped
- Failed (preview) (optional; only when evaluation fails)

### Apply (activity verbs: “what is happening now?”)
- Installing…
- Skipping…
- Verifying…
- Failed

### Apply (result states: “what happened?”)
- Installed
- Already present
- Skipped
- Cancelled (user denied/cancelled installation)
- Failed

### Verify (result states: "what is the current state?")
- Confirmed (app is installed)
- Missing (app not installed - needs action)
- Failed (verification error)

### Undo (result titles: "what did the undo do?")
The first one that fits is the title:
- Undo ran into a problem (a live command returned an error or no answer)
- Nothing was undone (no answer shows that something went back)
- Partly undone (something went back, and not every entry of the run that was asked for is reported as put back or left untouched, a part did not run, the engine gave a warning or a note that can speak of something left, or files of Home Manager stay)
- The settings are back (the undo was only about the settings, and none of the above: its apps stay)
- The apps are back to how they were (none of the above, and nothing says whether the setup also put back settings or files, or something can stay that no undo takes back: a part that a package manager added along with an app, a folder that holds other files by now, or what the one-time setup of this run put here: “What the one-time setup put on this computer stays.” After a restart Endstate does not know that)
- Back to how it was (something went back, and none of the above)

## Rules

- Preview shows decisions only (no “would”, no in-progress verbs).
- Live activity shows verbs only (in-progress, may include spinners).
- Once an app reaches a terminal state (Installed / Already present / Skipped / Failed / Cancelled),
  it must never show an in-progress verb/spinner again.

---

## Engine Event Schema (Summary)

**Full schema:** See `../endstate/docs/event-contract.md`

### Engine Status Enum

Emitted in `item` events via `status` field:
- `"to_install"` - Preview: will be installed
- `"installing"` - In progress
- `"installed"` - Successfully installed this run
- `"present"` - Already on system (no action needed)
- `"skipped"` - Skipped by filter/policy
- `"failed"` - Failed (reason discriminates type)

### Engine Reason Codes

Emitted in `item` events via `reason` field (nullable):
- `"already_installed"` - App already on system
- `"install_failed"` - Real install failure
- `"missing"` - App not installed (verify phase)
- `"user_denied"` - User cancelled/denied (heuristic, unreliable)
- `"filtered"` / `"filtered_runtime"` / `"filtered_store"` - Excluded by filter
- `"sensitive_excluded"` - Excluded for security
- `"detected"` - Found during capture
- `"manual_required"` - App cannot be auto-installed; needs manual action
- `"backend_unavailable"` - The computer is not set up to install it; skipped. Where the one-time setup exists the row reads “Needs the one-time setup”. Before a run that can do that setup, and that also has something to do without it, a row above the buttons asks: “Nix”, “Set up once, with your password. 18 apps come from it”, or “Chocolatey”, “A free service. 1 app comes from it”, with “Leave these apps out” and “Set it up”. Until one of them is pressed these apps count as “need the one-time setup”, and Install goes without them. After “Set it up” they are ready, and one line below the counts says what the run does: “Your password, once”, “At the start. 18 of these apps need it”, or “Chocolatey is set up first”, “Install does it. 1 of these apps comes from it”. The yes holds while the person answers the other questions, and also for an app that needs that setup only after an answer. A run that has nothing else to do does the setup without the question, and has that line. The words of the engine stand behind “See them”, and what a yes means beyond that, such as a lasting right, stays on the line. A setup that Endstate cannot run has a box. Beside “Try again” that box has the first sentence of the engine, and the rest stands behind “See them”. The box has the engine's words, before and after the run and in a check, as long as their number is the number of apps that the screen counts. Else its first sentence has no number, as in “Some apps here need a setup that happens once on this computer and needs the administrator password.” on Linux, “Some apps here come from Chocolatey, a free service that installs apps on Windows.” on Windows, or “The one-time setup was cancelled, so the programs that need it were left out.”. The list behind it names the apps that the screen counts
- `"build_failed"` - Its package could not be downloaded or built. The result says what the engine says of it, and without that what a person can do next
- `"file_conflict"` - Another package already provides one of its files. The same, and the sentence of the engine names the other one
- `null` - No specific reason

### Engine Phase Enum

Emitted in `phase` events:
- `"plan"` - Planning (maps to UI "preview" or "apply" depending on context)
- `"apply"` - Executing changes
- `"verify"` - Verifying current state
- `"capture"` - Discovering installed apps

### Capture Progress

A look is indeterminate: no screen says how many apps there will be, how far it is, how long it takes, or which app it looks at now. Below the apps stands one card with a ring that turns, the step, and the time since the look began. It is there from the first moment, before the engine says anything.

| What the engine says | Title without an earlier look | Card |
|----------------------|-------------------------------|------|
| Nothing yet, or the stage `inventory` | “Finding your apps” | “Looking for your apps”, “14 s” |
| `settings` (app settings and Windows settings) | “Looking at this computer” | “Reading their settings”, “48 s” |
| `packaging` during the look | As before it | As before it: the engine only packs its answer |
| The event `waiting`, or another run of this app | “Waiting for another run of Endstate” | “Waiting”, “6 s”. The time of the look begins when the wait ends |
| The look is over | “Save 64 apps” | It fades, and the name of the file and “Save” come in its place |

- After a minute the card says “Still looking for your apps” or “Still reading their settings”, and “1 min 40 s. It goes on when you go back”.
- The line below the title is “Nothing on this computer changes”. While another run goes first it is “This screen goes on by itself when it is finished”, or the app that is waited for.
- A screen reader hears each step once, and never the seconds.
- An engine without stages keeps “Looking for your apps” until its answer. An unknown stage changes nothing.

The apps stand on the board while the engine looks, and stay there when the answer comes:

- With an earlier look, the title is **“Looking at this computer”**, and the line below it says **“You see your apps from 15:04”**, or “from 30 Dec” on another day. Its apps stand there at once, bright, and none moves. New ones come with the answer.
- Without one, the box for the apps stands there empty. On Windows the engine names all installed programs at once, and then reads their icons. The names come together with their letters, and each icon takes the place of its letters. A name that comes later stands behind the others.
- **Nothing is counted or marked before the stage `settings`.** Then the apps that the engine named have their number: **“64 found”**. What the engine has not said has no number, and no dash.
- The search and the views are there as soon as the tiles are apps, and not only names of programs. Save waits for the end of the look.
- Closing the window during a look asks nothing, because a look changes nothing.

While the file is packed, the page says what goes into it, and no stage and no time.

### Capture Compatibility and Package Sources

The deprecated item status `captured` maps to **Detected** only during capture. Canonical capture items use `status: "present"` with `reason: "detected"`. Unknown item statuses are rejected; they never fall through to **Excluded**.

The engine owns capture source coverage. The GUI invokes ordinary capture without Store include/exclude flags or a Store toggle. An app is labeled **Microsoft Store** only when the engine explicitly reports `source: "msstore"`; the GUI never infers Store identity from a package ID.

Successful capture may include distinct non-fatal warnings:

| Warning code | GUI copy |
|--------------|----------|
| `store_source_unavailable` | “Microsoft Store apps could not be included in this capture.” |
| `winget_source_unavailable` | “Community-repository apps could not be included in this capture.” |
| `store_version_unpinned` | “Affected Microsoft Store apps will restore to the latest available version rather than the exact captured version.” |
| `optional_driver_unavailable` | Not shown in the primary result. Retained in engine output and technical diagnostics. |
| `earlier_settings_left_out` | The sentence of the engine, because it alone knows why. Without one: “Some earlier settings of Notes are no longer in the save” |
| `earlier_settings_kept` | “The save still has earlier settings of Notes that Endstate does not save any more, for example because they can hold a login. Save this computer again to leave them out.” |
| `earlier_settings_unchecked` | The sentence of the engine, and “Look at them before you give the save to anyone.” |
| `earlier_settings_not_found` | “Endstate found no settings of Notes on this computer, so the save keeps the earlier ones.” |
| `pinned_version_kept`, `pinned_version_dropped` | The sentence of the engine |
| `left_out_joined` | The sentence of the engine, and “To leave it out, save this computer again without it.” |
| `excluded_same_app_left_out` | The app that left stands in “… that Endstate found before is not in it”, with the reason “It is the same app as one that you left out”. When the app cannot place it, the sentence of the engine |
| `uncertain_match` | The sentence of the engine. When it is about an app that the person left out, also “If you do not want that one either, save this computer again without it.” |
| `config_not_carried` | For a save of this computer, the sentence of the engine. On a setup, “Endstate cannot bring the settings files of “Notes” to Linux, so they stay in the save.”: the sentence has names as the setup calls them. The page before the run leaves it out where the box of the settings says how many cannot come along. The sentence about checks and Home Manager is in plain words, and waits behind “1 note about this setup” when it is the only one. Another sentence that names nothing of the setup stays as it is |
| `apps_wait` | “At least one app of this setup waits, because it can be a program that was left out of the save. This run does not install it.” The names stand only in the sentence of the engine, so they are for the details |

Warnings do not hide captured apps, the produced artifact, or the successful result.

The engine saves some settings files as they are, and a login that a person typed into one of them goes along. So the
page that asks for a password says what anyone can read without one, and the page of a finished save says “No password.
Anyone who has it can read it”. Both stand there for every file, whatever is in it. When a
file without a password names extensions or tools, it goes on: “Keep it private: it names your extensions and tools”. It
has only the kinds that are there. A locked file says nothing of this, because nobody reads it without the password. A page that makes a file for someone
else needs the same words.

---

## GUI StatusKey Enum

Internal UI status keys (canonical filter/logic keys):
- `present` - Already on system
- `to_install` - Will be installed (preview)
- `detected` - Found during capture
- `installing` - In progress
- `installed` - Successfully installed this run
- `skipped` - Skipped by filter/policy
- `failed` - Failed (semantic meaning varies by phase)
- `cancelled` - User cancelled

---

## Canonical Mapping Tables

### Table 1: Engine Status → GUI StatusKey

| Engine Status | GUI StatusKey |
|--------------|---------------|
| `present` | `present` |
| `to_install` | `to_install` |
| `installing` | `installing` |
| `installed` | `installed` |
| `skipped` | `skipped` |
| `failed` | `failed` |

**Note:** Reason codes further discriminate meaning (see Table 2). During
capture, contract status `present` with reason `detected` resolves to the GUI
key `detected`. GUI 2.21.3 also accepts the already-shipped engine 2.24.1
compatibility status `captured` and resolves it to `detected`; this is not a
new engine-contract status.

---

### Table 2: Phase-Aware Status Resolution

**Critical semantic rules** (phase, statusKey, reason) → UI label + color:

#### APPLY Phase

| StatusKey | Reason | UI Label | Color | Meaning |
|-----------|--------|----------|-------|----------|
| `installing` | * | INSTALLING | info (blue) | In progress |
| `installed` | * | INSTALLED | success (green) | Successfully installed |
| `present` | * | PRESENT | muted (gray) | Already on system; nothing changed |
| `skipped` | `already_installed` | PRESENT | muted (gray) | Already on system (NOT "Skipped") |
| `skipped` | `user_denied` | CANCELLED | warn (yellow) | User cancelled (NOT "Failed") |
| `skipped` | * | SKIPPED | warn (yellow) | Skipped by filter |
| `skipped` | `manual_required` | MANUAL | warn (yellow) | Requires manual installation |
| `failed` | `install_failed` | FAILED | error (red) | Real install failure |
| `failed` | * | FAILED | error (red) | Unknown failure |

In apply and preview, colour marks a change or a problem. An outcome that
changed nothing (PRESENT, and a restore row's UP TO DATE and NOT IN SETUP) is
muted, so the rows that changed or failed stand out in a long list. A filter
chip takes the colour of the rows it filters.

Status text reads its colour from the `--status-*` tokens in
`src/styles/globals.css` (through `getColorClasses`), not from the shared
semantic fills. In the light theme every coloured status reaches WCAG AA, at
least 4.5:1, on white, the panel, the muted surface and a chip's 10% tint;
muted status text uses the shared muted grey, which reaches AA on the same
surfaces. The dark theme keeps the colours these rows had before, except DETECTED, which
moves from teal-600 to teal-400, the shade its class already asked for. Ratios on white
(light) and on the dark background (dark):

| Colour | Labels | Light | Dark |
|--------|--------|------:|-----:|
| success | INSTALLED, RESTORED, CONFIRMED | 6.02 | 8.33 |
| warn | MANUAL, CANCELLED, SKIPPED, MISSING | 6.04 | 8.95 |
| error | FAILED | 6.41 | 5.06 |
| action | TO INSTALL, TO RESTORE | 6.77 | 5.27 |
| info | INSTALLING, CHECKING | 6.65 | 7.58 |
| detected | DETECTED | 6.64 | 10.23 |
| muted | PRESENT, UP TO DATE, NOT IN SETUP | 6.08 | 6.07 |

`src/lib/status-contrast.test.ts` checks these from the stylesheet.

#### VERIFY Phase

| StatusKey | Reason | UI Label | Color | Meaning |
|-----------|--------|----------|-------|----------|
| `present` | * | CONFIRMED | success (green) | App is installed |
| `installed` | * | INSTALLED | success (green) | App is installed |
| `skipped` | `already_installed` | CONFIRMED | success (green) | App is installed |
| `failed` | `missing` | MISSING | warn (yellow) | App not installed (needs action, NOT error) |
| `failed` | * | FAILED | error (red) | Real verification error |
| `to_install` | * | MISSING | warn (yellow) | App not installed |

#### CAPTURE Phase

| StatusKey | Reason | UI Label | Color | Meaning |
|-----------|--------|----------|-------|----------|
| `detected` | * | DETECTED | detected (teal) | Found on system |
| `present` | `detected` | DETECTED | detected (teal) | Found on system |
| `skipped` | `sensitive_excluded` | PROTECTED | warn (yellow) | Excluded for security |
| `skipped` | `filtered*` | EXCLUDED | muted (gray) | Excluded by filter |
| `to_install` | * | NOT FOUND | muted (gray) | Not on system |
| `failed` | * | ERROR | error (red) | Detection failed |

#### RESTORE rows (config settings restored during apply)

Config-restore progress arrives as engine `restore-item` events (see
`../endstate/docs/contracts/event-contract.md`, "Restore-Item Event"). These are **settings
rows**, not app rows: they use restore verbs, never the app "INSTALLING" verb.

| Engine restore status | UI Label | Long label | Count phrase | Color | Meaning |
|-----------------------|----------|------------|--------------|-------|---------|
| `restoring` | RESTORING | Restoring… | — | info (blue) | In progress (transitional) |
| `restored` | RESTORED | Restored | restored | success (green) | The action changed the target |
| `skipped_up_to_date` | UP TO DATE | Already up to date | already up to date | muted (gray) | Target already has the saved state, or an optional `delete-glob` folder is absent (nothing to delete) |
| `skipped_missing_source` | NOT IN SETUP | Not included in the saved setup | not in saved setup | muted (gray) | An optional settings file the saved setup does not contain; nothing changed |
| `failed` | FAILED | Failed | failed | error (red) | The action could not complete, including a required file the saved setup does not include |

`skipped_missing_source` is neutral: the engine emits it only for an optional
entry whose source the saved setup does not contain (a required entry with a
missing source fails instead). Absence of configuration is not a failure. It is
a different meaning from verify **MISSING** (an app that is not installed),
which keeps its warn mapping.

**Preview (dry run).** The engine keeps the per-item status `restored` in a
preview, where it means the action would change the target; `dryRun` is a
run-level flag. The GUI takes the run's flag (the
envelope's `data.dryRun` once the run ends) and shows preview language, never
RESTORED:

| Engine restore status (dry run) | UI Label | Long label | Count phrase | Color |
|---------------------------------|----------|------------|--------------|-------|
| `restoring` | CHECKING | Checking… | — | info (blue) |
| `restored` | TO RESTORE | Would restore | would be restored | action (blue) |
| other statuses | as above | as above | as above | as above |

**Counts.** Every settings count (settings chip, progress line, result modal)
comes from one source: the reconciled restore rows, one per
target. The apply envelope carries no restore summary, so the GUI never reads
or invents one. When everything came, the result has the names and no count:
“Settings came back: Notes and 4 others”, or “The settings were already here”.
A file that nothing needs and that the save does not have changes none of these
lines. It stands behind “See them”, which has each app and its files. When
something else came too, such as files of the setup itself, the line is “What
happened to the settings”.
After a failed restore the line below the heading of the result reads “Some
settings did not come back”; a try reads “This was only a try, and it found
problems”, so it never claims a completed setup.

**Row presentation (never surface the raw engine copy-spec):**
- **Primary text** = `<module display name> · <target file basename>`, e.g.
  `Notepad++ · contextMenu.xml`. The module display name is the engine-provided
  name resolved from the restore item's module context (`module` field /
  `configSetId` / `captureId` → `restoreModulesAvailable`), or the module id
  derived from the source path `./configs/<module-id>/…` when no display name
  resolves — falling back to `<module-id> · <basename>`. The raw
  `/copy:<source>-><target>` spec is **never** shown inline.
- When the engine sends a `label` (the manifest restore entry's human `reason`,
  engine 2.32.0 and later), the label replaces the file basename, for example
  `Windows keyboard: repeat delay and rate · Delay before a held key starts
  repeating`. A registry row (`registry-set` or `registry-import`) without a
  label shows only the module name: its target names a registry key or value,
  and the default UI never shows registry references.
- Under a group heading (for example “Windows settings”) a row with a
  `label` shows the label alone, for example `Keyboard repeat delay`: the
  heading already says what kind of setting it is. Everywhere else the row
  keeps its module name.
- **Secondary text** (muted) appears only on a `failed` row, where it gives the
  reason. Every other status label already says what happened (UP TO DATE,
  NOT IN SETUP, RESTORED), so a restatement only adds noise. The GUI prefers a
  clean engine message (for a `failed` item, its error text). Without one the
  canonical string is “Couldn’t restore this file”. A registry row restores a
  setting, not a file, so it reads “Couldn’t restore this setting”; it always
  uses this canonical string, because its engine message names registry
  internals. A preview or dry run restores nothing, so there the canonical
  string reads “Couldn’t check this file” or “Couldn’t check this setting”.
- **Hover title:** the row's full visible text comes first, because a long row
  truncates. The raw source→target detail follows; it never appears as inline
  row text. A row with no source (`registry-set`) shows only its target. A
  registry row adds the engine message.
- **One row per item across its lifecycle:** the transitional (`restoring`) and
  terminal (`restored`/`skipped_*`/`failed`) events share a stable identity
  (target path) and **update one row in place** — they never append a duplicate.

#### The Home Manager configuration

A setup for Linux or macOS can hold a Home Manager configuration. The engine
reports it as an item with the name `home-manager` in the phase `config`. Its
row reads “Home Manager configuration” with a label and one plain sentence. It
is neither an app nor a setting: no count and no filter chip has it.
`src/lib/home-manager-item.ts` holds the words.

| Engine status | UI Label | Sentence | Color |
|---------------|----------|----------|-------|
| `would_configure` | TO ACTIVATE | The setup will activate it | action (blue) |
| `configuring` | ACTIVATING | Endstate is activating it | info (blue) |
| `configured` | ACTIVATED | It is active now | success (green) |
| `action_required` | MANUAL | Not activated, because you have one of your own. Import the module that Endstate made into it. | warn (orange) |
| `failed` | FAILED | The reason, or “Couldn't activate this configuration” | error (red) |
| `present` | CONFIRMED | It is active | success (green) |
| `skipped` | SKIPPED | The reason, or “Endstate left it out” | muted (gray) |
| any other | UNKNOWN | What happened to it is not known | warn (orange) |

- A failure is one of the configuration. It never reads “Couldn't install this app”.
- The result of the run decides when an event is missing. A row that is still
  ACTIVATING when the run is over becomes UNKNOWN.
- The engine's message, an unknown status and the place of the module to import
  are only in the hover title.
- After an undo, a row that says ACTIVATED stays, because no undo of a setup
  takes the configuration back.
- “Verify setup” uses the same name and reasons. An outcome that it does not
  know reads “The result of its check is not known”.

#### Settings that belong to no app (Windows and desktop settings)

A module ID is `<tier>.<name>`. Modules of the `apps` tier, and IDs without a
tier from older engines, hold an app's settings. Modules of any other tier hold
settings that belong to no app; the engine never shows them as an app. The GUI
reads the tier only through `src/lib/settings-kind.ts` and shows these groups:

| Tier | Group heading | One / many | Entry noun |
|------|---------------|------------|------------|
| `windows-settings` | Windows settings | Windows setting / Windows settings | value / values |
| `desktop` | Desktop settings | desktop setting / desktop settings | value / values |
| any other non-app tier | Other settings | other setting / other settings | entry / entries |

- **The card of a save:** the group has its own title with its count, beside
  “Settings of apps”. Its rows carry no association line, and they are not
  counted as settings of an app that Endstate does not know.
- **Consent:** the group has its own list with its own “Tick all”, below the
  settings of apps. The line on the page says that these stay off until the
  person chooses them. Each module shows its entry count with the
  entry noun. Nothing in it is selected by default. The restore filter receives
  the module's full ID.
- **Counts:** a count of settings modules names each group apart, for example
  “The settings of 4 apps and 7 Windows settings come along”; three groups read
  “a, b and c”. Before the switch is on, they “can come along”. Settings whose
  tick stands and that no run brings are not counted, and the line says so.
- **Results:** all restore rows stand behind one line, a failed one first, each
  by its label alone. The settings counts still come from all
  restore rows together.
- **Capture results:** the group lists under its own heading, never under
  “Settings only — app installation not included”. Per-module engine notes
  stay behind Details. A value that nobody set on this PC is no loss, so the
  finished save does not say it.
- A setup run carries no verify result for these settings: the engine checks
  them only in `verify` and `rebuild`. There, a captured value check that the
  same run did not restore comes back as `status: "skipped"` with
  `reason: "not_restored"`; a standalone `verify` skips every such check. The
  scheduled-check drift count reads only `summary.fail`, so these skips never
  count as drift. “Check it” after a setup has one quiet line for all of them:
  “7 saved values · Endstate does not check these here”. A setup writes them and
  does not read them back, so nothing says that they were checked. The title never
  says more than “Everything that was checked is here”. When the check could look
  at nothing, the title is “The check is not complete”. A title never stands
  alone: without a line about a check, the next one says “There was nothing here
  that Endstate could check.”, “Endstate did not say how each check ended.” or
  “Endstate did not say what is missing.”
  They are in no number of checks, and no name of a check type, such as
  `registry-value-equals`, stands on a screen.

#### The apps of a setup, before and after a run

A long setup must still show at a glance what happens and what needs the
person. Every app stands in exactly one group, and the heading, the counts, the
list and the button use the same numbers (`src/components/app/setup/rows.ts`).
The table [When each sentence of Save and Set up is true](#when-each-sentence-of-save-and-set-up-is-true)
has every group with its words.

- **The heading counts, the line below it judges.** After a run the heading says
  how many apps are ready to use. An app that needs a restart is not one of them.
  The line below it reads “The setup did all that you asked” only when every app
  of the run and every ticked setting came, and every other app is here or was left
  out by the person. Otherwise it names what is missing: “1 didn’t install, 1 did not get
  your yes”, “Some settings did not come back”, “The other 4 wait here until you
  choose”. Each has a row with its reason below. Before the run “Check again” is there
  when another look can help. A try, an error and an unknown end have words of their own.
- **More than one kind of trouble has one count:** “2 left for you”. A press on it
  leads to those apps and to the list with their buttons.
- **A restart is one line for all apps that need it:** “Restart the computer to finish
  2 apps. Choose Restart, not Shut down”, the last part only on Windows. These apps have
  no row and no button, because Endstate cannot do it for them.
- **An app is judged by what the run was asked to do.** An app that the person
  left out, and an app that nothing here can bring, are no failure of the run.
- **Settings are judged by their tick.** Ticked settings that did not come back
  are all named, each with the reason and with what the person can do. That is
  also so when they stayed out because their app was not in the run, or because
  Endstate did not find the app here.
- **What a run leaves alone is always said.** Some settings would do harm on
  another computer, so a run does not bring them. The engine’s sentence about them
  stands there before and after the run, whatever has a tick. When the person
  chose their app, the run did not do all that was asked.
- **What is not known is said to be not known.** “Not checked” is an app
  that nobody could look at. The run tries it, so the button counts it, and “Check
  again” stands beside it. “Endstate did not say how this ended” is an app of
  which the engine says nothing after a run.
- **A tick says what it does.** “Install Notes” installs it. “Look for Notes” only
  looks at its place on a network, so no number of installs has it.
- **Two apps that lead to the same package are one:** one tile, one tick, and the
  search finds it by both names.
- **What is left stands in one list, “Left for you”.** Apps that failed come
  first, with “Try again”. Those that did not get a yes have “Ask again”. Then
  settings that are not in: “Open it once and close it. Then put its settings in”
  with “Put settings in”, or “It was open, so its settings did not come back. Close
  it first” with “Try again”. The button works in its place, and its row says how
  it ended. Settings that only wait for a start are no failure, so their row is not
  amber. “Show 3 more for you” opens the other rows in a card.
- **What can do harm stands in sight.** Some settings are safe to bring and not safe
  to use before a person looked at them, such as the folder pairs of a sync. The
  engine's sentence about them (`settings_need_a_look`) stands beside the icon of
  the app, under “Left for you after the setup” before the run and under “Left for
  you” after it. It is never one of the “notes about this setup”, and never behind
  “Show 2 more for you”.
- **A no is no failure of the installer.** The app “did not get your yes”, and its row
  has “Ask again”. A window that somebody closed, a no and a computer that does not allow
  it look the same to Endstate, so no sentence says “You said no”.
- **Settings that the person left off are not mentioned after the run.** “The setup did
  all that you asked” covers it.
- **An app that cannot come has one name before and after a run:** “stays behind”,
  in the count, on its tile and in its details. After a run an app that was “not
  known yet” is one of them.
- **An app whose name alone fits is a question:** “Is this the app that you had?”.
  “It’s the same app” is only for an app that the engine knows.
- **A failed app has a reason in plain words** (`src/lib/setup-reasons.ts`), such
  as “Couldn’t download or build this app”. The words of its installer can name
  paths, so they stand in the details of the app.
- **An app in place of another one** has the icon of the saved app until the run starts,
  so that a person finds it. From the start of the run, in the result and in the undo it
  has its own icon, where Endstate knows one (`asComes`).
- **One main button.** It says how much it does: “Install 3 apps”, “Bring back
  the settings”. With nothing ready it leads to the next choice, such as “Choose
  2 replacements”. When every look failed it is “Check again”. With nothing left
  to do it is “Done”.
- **A program that needs the administrator password has a way on**
  (`src/lib/administrator-step.ts`). Endstate never asks for that password and never
  runs the line. Before the choice the option says “It needs the administrator
  password. You install it yourself, and Endstate shows you how.” After it, and on
  an app that is a system package itself, the row is one “to get yourself” and says
  “It needs the administrator password, so you install it yourself. Copy this line
  into a terminal. It installs the package “{package}”. After that, press “Check
  again”.” with the line and “Copy command”. A row for a replacement starts with “You chose “{name}”.”. The line is
  there only when the engine names the package manager and the package, the name has
  only letters, digits and `.`, `_`, `+` or `-` and does not end as a file does, and no other package is in the way. Else
  the row says “Its package is called “{package}”. Install it with the software
  centre of this system.” “Check again” looks once more, before a run and after
  it. Before a run a line beside
  the apps says “{name} needs the administrator password. Press {name} to see how you
  install it.”, or how many do. During a run it ends with “You install it yourself after
  this setup, and Endstate shows you how.”
- **Every end names the way back** (`src/components/app/setup/way-back.ts`). “Undo this setup”
  takes back the apps and the settings of the run. “Undo the settings” is there where the engine cannot take back apps, and the text above
  it says that they stay. When more than one run is behind the result, or one gave
  no answer, the button is “Undo changes” and opens that page. Without an undo the
  text says so, or names “Undo changes” on the page with the saves.

#### Set up, from the save to the run

- **The first page has the places that hold saves:** “Endstate Cloud” and “This computer”. A save shows its name,
  small pictures of its apps, how many there are and its day: “64 apps, saved 14 Dec”. Its name has no ending, unless
  two saves would have the same name then. “Open another file” is there for the others, and a file can be dropped
  anywhere in the window: “Drop to open it”. An empty place says “Nothing here yet”, and the place online says “Sign in to
  see your saves” until somebody is signed in.
- **A file that is no save changes only the line below the title.** It turns amber and says why: ““holiday.jpg” is not a
  save, so nothing was opened”, with “Open another file” beside it. The places stay as they are.
- **The apps of a save show before Endstate has looked.** The title is “Looking at this computer”, and each app
  becomes bright when the engine has looked at it. No number says how far the look is.
  Settings whose app is not in the save stand after all apps and are no app in any number. The engine says which those are.
- **Nobody waits for a look that they left.** The engine ends it, and the first page says “Endstate still ends the last
  look. You can already choose the next save.” The save opens with its apps at once, and its own look starts after the
  other one.
- **While it installs, the title is “Setting up this computer”** and the apps stay in their places. One card has the
  app at work: “Installing from Winget. Windows may ask for your yes”. The last part is there only for package managers
  whose installers can ask, because Endstate cannot see the window of Windows.
- **An app that takes long says since when:** after five minutes the card reads “Still installing, since 13:00. If its
  installer shows a window, answer it there”. Where installers have no windows it ends with “A large app can take long”.
  An extension or a tool says the same, with “A large one can take long”.
  No sentence guesses how long it still takes.
- **There is no “Pause”.** The engine cannot pause a run.
- **A run that stopped keeps its apps on the page:** “The setup did not finish”, “32 of 73 apps are here. The other 41
  are waiting”. “Carry on with 41 apps” starts the same setup again, and what is here already is left alone. “Back
  to your choices” looks at the computer anew. “See what happened” opens the reason of the engine, what can go back,
  and the steps. When no app waits, or the engine named none before it stopped, its reason and what helps stand in the
  line below the title too.
- **The button “About” in the row of a save** opens a card beside it: when the file was made, what it holds, its place,
  and what a person can do with it: “Show the file”, “Copy to Endstate Cloud”, “Delete it”. A save that is only online has the card too, with “Delete it”. “Delete it” asks first: “Delete example-save?”, “You cannot get it back.”, with “Keep it” and “Delete it”. For an online save it says “All its online versions go, and you cannot get them back.”, and “Its file on this computer stays.” only when Endstate knows that file and it is there. After “Delete it”, the row of an online save says “Deleting” and cannot be opened until the list is read again. The page of the setup has no such button,
  because it is about the computer and not about the file.
- **What a person can turn on stands in a box below the counts:** “Bring back the settings of 39 apps”, “Off until you
  turn it on”. When it is on, the box says that yours are kept for undo and from what day the settings are, and the line
  below the title counts: “From desktop of 14 Dec. 39 bring their settings”. The list of the settings is below the
  buttons: “See the settings”. The files that the setup writes itself have a box of their own, with “See the files”.
- **The choices come one app at a time:** “What should replace Paint Box?”, “1 of 27”. A press on an option takes it, and
  the next app comes. The first option is “Suggested”.
- **Settings have the day of their save.** “The settings of 4 apps come back from the save of 14 Dec”, because they take
  the place of those of today. A save that was updated later can have older settings of some apps, so no line says of
  what day the settings are.
- **“Tools, parts and drivers”** are what a computer has beside the apps that a person opens, such as a runtime, a
  graphics driver or a Windows update. They stand after the apps, and each says its state.
- **“Also on this computer”** are the programs that Windows names and that the answer of the engine does not have. They
  stand after everything else in Manage, and their card says “Not checked”. They count as apps on this computer, so a
  title has as many apps as the screen shows, and in no other number. When there are only these,
  the title is “No apps from a package manager”.

#### The Save screen (what is in the file)

While Endstate writes the file, the title is **“Packing 64 apps”**, and the apps go from the board into the file. The line below it is “Your apps and their settings go into one file”. The engine gives no number, so none stands there.

A group of settings is in the file or it is not. It has one switch, and every card
that has the group shows it.

- **A look never changes a switch.** Only a press does, and the newest press wins:
  who saves both parts of a left-out app also saves that app when it is back.
- **A line gives the true reason**, from what the engine says and what the person did.
- The switch of the settings stays in sight at 800 by 600. With more apps than four rows of icons can hold, a person may
  have to scroll to it, and “See the settings” stays in sight.
- **One line stands below the title**, with its button. The others, and the notes of the engine, are behind the button
  “3 notes”. A thing that was in the save and is not found now comes first, then a place that could not be read. So the
  line about a loss stays in sight at 800 by 600. While a place could not be read, its button is “Look again”, and
  “That's right” is behind the button with the notes.
- A line with more than three names has the first two of them, and “and 28 more”. All of them are behind the button.
- A line names a thing once. It has a button only when the button does something.

What a person reads around the board:

| Situation | Words |
|-----------|-------|
| Nothing to say | “Click an app to see what is saved” |
| A place could not be read | “Endstate couldn't read Winget, so some apps or settings may be missing”, with the button “Look again” |
| No app was found | Title “No apps found”. Below it what could not be read, and “Nothing on this computer has changed”. The only button is “Look again” |
| The name is in the folder already | A question in the middle of the page: “my-computer is already there”, and below it “It was saved today at 14:02.”, or “A file with this name is in the folder.” when nobody knows the time. Then comes “If you replace it, that file is gone.” The answers are “Keep both”, which has the focus and writes over nothing, “Replace it”, and “Cancel” |
| The file could not be written | Title “Your file was not saved”. The line below it says why, and what helps. The file is there with an amber dashed edge. The buttons are “Try again” and “Save to another place”, each only when it can help |
| The disk is full | “The disk is full. Make room on it, or choose another place. Nothing is lost” |

**One tile for an app and its settings.** The engine says which settings belong to which app (`appsIncluded[].moduleIds`), and the screen matches nothing itself, also not by a name. Settings have a tile of their own only when no app on the list owns them (`modulesWithoutApp`). It stands after all apps, has the name of their program, and is no app in any number: the title is “Save 108 apps”, and the last number below is “1 settings only”. Its picture is the icon of that program when Endstate has one, and else its letters, never the sign of the system settings. Its card says “Settings without their app”, with the switch “Save these settings” and how much there is. A fact stands below only when something is not as usual.

On the card of an app the switches are “Save this app”, “Save its settings” and, when the engine names such files, “Keep a
copy of files that a setup does not bring back”. Files are counted as “3 files and folders”, because the engine counts
entries, and one of them can be a folder.

**The password.** When the engine can lock, a page stands between “Save” and the file: “Lock the file with a password”. It
comes for every file that a person saves, and never for the daily save or an online copy.

- The line below the title says what anyone can read: “the settings of 39 apps”, or “the list of your apps”. With
  extensions or tools in the save it names these too: “the settings of 39 apps and the names of your extensions and
  tools”, or “the list of your apps, extensions and tools”. Only the kinds that are there stand in it. Its button “Is a
  login in it?” opens a card with what Endstate found, what it cannot tell, and where it found none. “Endstate looked, but
  cannot find every kind” stands with the last one. No words say that there is none.
- The two buttons are “Lock and save” and “Save without a password”. Both are always on. “Lock and save” with something
  missing leads to that field, and the reason stands below it: “Type at least 12 characters”, “3 more characters needed”,
  “A tab or a line break cannot be in it”, or “Not the same as the first one”.
- “**Write it down.** Nobody can open this file without the password. Endstate cannot reset it or look it up.”
- A no holds for this computer as the place. The next time the line “No password, as last time” stands below the title of
  the board, with “Add a password”. A file for another place, and a login that Endstate found, bring the page back.
- The file gets its name after the choice: “desk (locked)” with a password. A file without one never has that end.
- While the engine locks the file, the title is “Locking the file”, and below it “This takes a few seconds”.
- When the engine ends without an answer: “It stopped before the file was locked. Often there was too little free
  memory. Close other programs and try again”, with “Try again” and “Save without a password”. Nobody knows the cause then,
  so no words claim one. Every other reason is the one of a save that was not written.

**A save opened with its password.** Until a setup begins, the page before the setup says above its buttons: “A copy without a
password is in Endstate’s own folder until you leave this save or close Endstate”. When the engine ended without an answer,
the page with the password says: “It stopped before the save was open. Often there was too little free memory. Close other
programs and try again.”

**The receipt.** The title is “Saved”. The line below it says where the file is, for example “In Documents, in the Endstate folder”, and “Copy it off before you wipe this
computer” when it is on the disk of this computer.

- **“Saved” has a tick, and promises what is in the file, and nothing more.** An app that is in the file without its
  settings has its own row below the file, so the title does not say it a second time. What was there at the look and is
  not in the file changes the title: “Saved, but not everything”, “Saved, but not everything is known”, or “Saved, but 1 app
  without settings” when another try cannot help. Then there is no tick.
- A row of “Left for you” names each app whose settings can come with another try: “Its settings could not be read, so
  only the app is saved”, with the button “Try again”.
- “Keep it up to date” is the switch of Manage and the settings too. On the receipt it says “Once a day, in the copy on
  this computer. This file stays as it is”. A person can erase the computer after a save, so the words never let the file
  look as if it follows. While the engine did not say whether the switch is on, the receipt has no switch.
- The buttons are “Show the file”, with an online backup “Copy to Endstate Cloud”, and “Done”. They share one row. “Back”
  leads to the apps, for another file.
- When the online backup has no room, the line below the title is amber: “Endstate Cloud is full, so the file is only on this
  computer”, with the button “See your saves”. “Copy to Endstate Cloud” is not there then, because it was just refused.
- **The file says what it lacks and how it opens**, in rows below its apps. “Not in it: Photos, documents, mail, settings of 3
  apps, and more” has the button “Full list”. The card behind it is “Not in the file. Copy these yourself”. It also has what
  stays on this computer by a rule with the reason, what the person left out, and the notes of the engine. “To open it” is
  “No password. Anyone who has it can read it”, and with extensions or tools in the save “Keep it private: it names your
  extensions and tools”, or “The password, and Endstate 3.28 or newer”. No receipt says that there is
  no login in a file.
- A login in a file without a password stands open above the file, in a box with an amber edge: “A login is in this file”,
  the app, “A web address with a login in it”, and “Leave its settings out”. That button leads to the page of the save, and
  the person saves again. The first app stands there, and “Show 2 more” has the others. “Endstate could not look for logins”
  has “Show them”. “Earlier settings are still in this file” says “Endstate cannot tell whether a login is in them”, with
  “Save again”. A locked file has none of these, because nobody reads it without the password.
- **A locked file says so in three places:** the title “Saved and locked”, a lock in place of the tick, and the end
  “(locked)” of its name. The line below the title asks to open it once on the other computer before this one is wiped.
  “Scheduled checks: They do not use this file” stands there when the checks are on. “Still there: desk, without a
  password” names a save in the same folder that anyone can read, with “Show it”. Endstate deletes none of its own accord.
- **A file from before that has a login in it** has the row “Still there: desk, with a login in it” on the next receipt, with
  “Delete it”, or “Show it” in a folder that is not the one of the saves. “Delete desk?” says “A login is in it. You cannot
  get the file back.” When the scheduled checks are on and use that file, it goes on: “Your scheduled checks use it, so they
  go off too. You can turn them on again after a save of everything.”
- The offer to keep an encrypted copy online is one quiet row, once in the life of an installation. It goes away with its
  own button alone, because the buttons of the page stand below it and would move under the pointer.

#### What a setup does (setup preview)

The preview shows what the setup and the engine say, one fact on each line, under
the name of an app or a place. A fact that a person can ignore is not there. A
text from the setup is cleaned (`src/lib/setup-text.ts`) and never decides what
kind of row it is.

| Line | When |
|------|------|
| “Example.Editor”, at the end of the row | The name of the app is not its package. The package shows in full, and a screen reader hears “Package: ” before it. For winget, “Example Editor” names `Example.Editor`, so no package shows |
| “Writes things down”, below the name | What the app is, in one line of the engine. Without it the maker stands there, and without both nothing does |
| “Version: 1.2” | The setup asks for this version and the run installs it. Not for Nix, which has the version in its package |
| “Source: example/tools”, “Source: Chocolatey” | The package comes from another source than usual, another package manager than usual brings it, or two apps share one box |
| “The run looks at this place on a network: …” | The setup looks for the app on a network. The place shows in full |
| “Copies from outside this setup: …” | A file does not come from the folder of the setup |
| “Contacts another computer” | A place of the row is on a network |
| “Setting this part up runs program code that this setup names” | A Home Manager row that names a source: a path, or the address of a flake |
| “This part is for Home Manager. Endstate does not check whether it runs commands as you.” | A Home Manager row without a source |
| “Endstate does not check it before the setup” | The Home Manager configuration that the setup brings, when the engine says that its look did not check it |
| “Windows settings from a file. This list does not name them.” | A file of Windows settings |
| “Not in this run” | The box is ticked and the engine says that the run does not bring the row. No count has it |
| “Its files come along. Its app preferences do not, because the app is not in this run.” | The lists of the run have the settings and not their app. The engine writes the files, and leaves out the rest |
| “Close Notes first, or they stay as they are” | The app is open, and the engine writes no settings of an open app |
| “Endstate could not check whether the app is open. Restart the computer and leave the app closed, then try again” | The engine could not read which apps run, so closing one helps nobody. The result has the same sentence |
| “Its app is not ticked.”, or another reason | Settings that cannot come. They have no box |

- **A box that waits for a yes starts unticked:** an app from another source, an
  app with a place on a network, and the files that the setup writes itself. No
  line asks the person to tick it.
- **“This setup changed since you chose. Look at what is ticked.”** shows when the
  setup says something else than when the person chose. The choices that it is
  about are back in their first state. It is a plain sentence, not a warning.
- **“What this setup will do has changed. Look at it, then install.”** shows when
  the ticks changed after the last look and the new look, which the main button
  makes first, says something else. The person presses the button again.
  Without a difference the setup goes on, and no sentence shows.
  A tick at the files that the setup writes itself brings a look at once, because
  only the engine knows which of them stay out. So one press is enough then.
- **“The setup file changed. Look at it again before you apply it.”** is the error
  of a look or a run after another program changed the file. A button beside it
  makes the new look. The title is “Nothing was done”, because the engine compares
  the file before it does anything.
- **“Setting up needs a newer engine. Update the app, then try again.”** is the
  error of every setup with an engine that is older than the app.
- **No text is cut.** A long place, version or value wraps.
- **No line claims more than the screen shows.** Endstate does not say that a
  package, a file or a configuration is checked, safe or the right one. The
  limits are in the specification `setup-writes-disclosure`.

#### When each sentence of Save and Set up is true

`{n}` and `{m}` are numbers, `{name}` is a name, and `{names}` and `{from}` are one name or a list. `{app|apps}` is the
first word for one, and the second for more. `{settings}` counts settings, such as “the settings of 2 apps and 1 desktop
setting”.

The tests have the same tables (`src/test/save-sentences.ts` and `src/test/setup-sentences.ts`). Random walks through
both screens compare each sentence with a model of the computer and of what the person did. A sentence that is not true,
or that is missing, is a fault. Change a table and this text together, with
`WRITE_SENTENCES=1 npx vitest run src/test/sentences.test.ts`.

**Save.** What the lines and the cards say of settings, and of what a look changed. The words of the receipt, and what
the engine says itself, are not in the table.

<!-- save-sentences -->

| Sentence | Where | True when |
|----------|-------|-----------|
| Endstate found {names} before, and does not find {it\|them} now | Line below the title, or behind the button with the notes | It was in the save, and this look does not have it. The button is “That’s right” |
| Endstate found {names} before. {It is\|They are} no longer on this computer. | Line below the title, or behind the button with the notes | The same, and the look proves it for each thing in the line |
| You left out {names}. Endstate can’t say if {it is\|they are} still on this computer. If {it comes\|they come} back, {it stays\|they stay} left out. | Line below the title, or behind the button with the notes | This look does not have it, and a list could not be read. The button is “Save it if it comes back” |
| You left out {names}. {It is\|They are} no longer on this computer. | Line below the title, or behind the button with the notes | This look does not have it, and proves that it is gone. A look never proves that a preference is gone |
| {names} {is\|are} left out | Line below the title, or behind the button with the notes | Its settings are here, and only an app that the person left out has them. The button is “Save it” |
| {names} is back and stays left out | Line below the title, or behind the button with the notes | A left-out app is here as another. The button is “Save it” |
| {from} is back as {names}. They stay left out. | Line below the title, or behind the button with the notes | A left-out app is here as more than one other. The button is “Save them” |
| , so {its\|their} settings are not in the file any more | Line below the title, or behind the button with the notes | After one of these three: the settings left the file with this look |
| , so some of {its\|their} settings are not in the file any more | Line below the title, or behind the button with the notes | The same, and other settings of it are in the file |
| Settings of {names} are in the save now. Before, they were left out with {from}. | Line below the title, or behind the button with the notes | The person left out only the app, and the settings are here without it. The button is “Leave them out”, and there is none when its switch also counts for settings that were in the save |
| Some settings of {names} are in the save now. Before, they were left out with {from}. | Line below the title, or behind the button with the notes | The same for a part of them |
| {from} is in the save now, as a part of {names}. Before, you left it out. | Line below the title, or behind the button with the notes | The person left out only this app, and a saved app that was there before has it as a part now. The button is “Leave both out” |
| Shared with {names}: the switch counts for {both\|all of them} | On the card of an app | Below the switch for settings: these apps have the same settings |
| Some are shared with {names}: the switch counts for {both\|all of them} | On the card of an app | The same, and the app also has settings of its own |
| Saved with {names} | On the card of an app | The app is left out, and these apps in the save have its settings. Also on a saved app, when only these bring what is saved of the group |
| A part is saved with {names} | On the card of an app | The same for a part of them |
| Left out with {names} | On the card of an app | The app is in the save, and only these apps bring what is on this computer of its settings. The person left them out |

<!-- /save-sentences -->

**Set up.** The sentences and counts of a setup before, while and after it runs. The notice of the one-time setup of a
package manager, the undo pages, the ticks in the list of the settings, and what the engine says itself are not in the
table.

<!-- setup-sentences -->

| Sentence | Where | True when |
|----------|-------|-----------|
| {n} {is\|are} another app than before | App differences below the title | So many apps come in place of another app |
| {n} {lacks\|lack} something that the old one had | App differences below the title | So many apps come or came with a known loss |
| In place of “{name}” | Below an app, on its card and for a screen reader | The app replaces the named app in the save |
| Replacement app | Below an app, on its card and for a screen reader | The app replaces an app whose saved name is unavailable |
| Would come without something the original had | Below an app, on its card and for a screen reader | The app has a known loss and is waiting to be installed |
| Came without something the original had | Below an app, on its card and for a screen reader | The app is here after an install and has a known loss |
| Comes without something the original had | Below an app, on its card and for a screen reader | The app was already here and has a known loss |
| {n} {app is\|apps are} ready to install | Title | A run installs so many apps. The line below the title names those that nobody could look at |
| {settings} {is\|are} ready | Title | A run installs no app that is known to be ready, and it brings these settings |
| Some settings of {name} are ready | Title | The same, and the other settings of each of these apps wait for the person |
| The files of this setup are ready | Title | A run only writes the files of the setup |
| {n} {app\|apps} could not be checked | Title | The look failed at so many apps, and nothing else is ready |
| Every app is already here | Title | This computer has every app of the setup, and the run brings nothing else |
| Choose what to set up | Title | The person left out an app, and nothing that is ticked can start. That is also so for the files of the setup alone |
| Nothing is ready to install yet | Title | A run would install no app and bring nothing else, the person left out none, and half of the apps or more are not here |
| Most apps are already here | Title | The same, and more than half of the apps are here |
| Almost every app is already here | Title | The same, and at least nine of ten apps are here |
| This setup has no apps | Title | The setup names no app, and the run brings nothing |
| From {name} | Line below the title | The setup comes from this save |
| {n} {brings its\|bring their} settings | Line below the title | After this. The settings of so many apps come along |
| This computer has all {n} {app\|apps} from {name} | Line below the title | Every app of the save is here, and the run brings nothing else |
| This computer has the app from {name} | Line below the title | The same, for a save of one app |
| {n} apps could not be checked | Line below the title | Nobody could look at so many apps |
| {names} could not be checked | Line below the title | The same, for one or two |
| The setup tries {it\|them} all the same | Line below the title | After this |
| Click an app to open it | Line below the title | The list is open |
| Setting up this computer | Title | A run works. The line below it counts its apps |
| {n} of {m} {app\|apps} | Line below the title | Of the `{m}` apps of the run, the engine said of `{n}` how they ended |
| done | Below an app, on its card and for a screen reader | The engine said that the run installed it, or found it here |
| failed | Below an app, on its card and for a screen reader | The engine said that its installer failed or got a no |
| not installed | Below an app, on its card and for a screen reader | The engine said that it passed the app |
| waiting | Below an app, on its card and for a screen reader | The engine said nothing of it yet |
| at work | Below an app, on its card and for a screen reader | The engine works on it now |
| {n} {app is\|apps are} ready to use | Title | So many apps are here, and none of them waits for a restart |
| No app was installed | Title | Every app of the run failed or got a no |
| {n} {app needs\|apps need} a restart | Title | No app is ready to use, and so many wait for a restart |
| {n} {app was\|apps were} installed with a problem | Title | No app is ready to use or waits for a restart, and the installers of so many reported a problem |
| Endstate did not say how this ended | Title | The engine does not say how the run ended, or how its only apps did |
| The setup is finished | Title | The run was about no app, and none is here |
| The setup did not finish | Title | An error stopped the run, and the engine did not say how all of it ended |
| The setup did all that you asked | Line below the title | Every app of the run and every ticked setting came, none waits for a restart, nothing is left for the person, and every other app is here or was left out |
| Some settings did not come back | Line below the title | A setting that the person ticked is not there after the run, and it does not only wait for a start of its app |
| {n} {app\|apps} did not come | Line below the title | There is no undo. So many apps are not here, the person did not leave them out, and nothing here can bring them |
| Endstate did not say how some settings ended | Line below the title | The answer has another word than the ends of a run for all of the ticked settings that may be missing |
| Not all of it is done | Line below the title | An error stopped the run, or the engine calls it done in part and no app and no setting on the screen says why |
| A part of it may be done | Line below the title | The engine does not say how the run ended |
| {n} didn’t install | Line below the title | So many apps failed, and none waits for a choice. Also after a run that stopped |
| {n} did not get your yes | Line below the title | The same, for apps whose installer got a no or no answer |
| {n} without an answer | Line below the title | The same, for apps of which the engine says nothing |
| {n} installed with a problem | Line below the title | The same, for apps whose installer reported a problem |
| Restart the computer to finish {n} {app\|apps} | Line below the title | So many apps are installed and need a restart |
| Choose Restart, not Shut down | Line below the title | After this, on Windows and when the line says nothing else |
| {n} {thing is\|things are} left for you | Line below the title | So many rows below the apps are left for the person, and none of them went wrong |
| {n} {other is\|others are} left for you | Line below the title | The run did all of its own part, and no choice waits. So many apps are to get yourself, need the one-time setup or were not looked at |
| {n} {other needs\|others need} the one-time setup first | Line below the title | The run did all of its own part, and so many apps wait for the one-time setup |
| {n} of {m} {app\|apps} are here | Line below the title | The run stopped. Of its `{m}` apps, `{n}` are on this computer |
| 1 of {m} {app\|apps} is here | Line below the title | The same, for one |
| All {n} {app\|apps} are here | Line below the title | The run stopped after its last app |
| The app is here | Line below the title | The same, for a run of one app |
| The other {n} are waiting | Line below the title | After this. The run did not come to so many apps |
| The other one is waiting | Line below the title | The same, for one |
| The other one waits here until you choose | Line below the title | One app waits for a choice |
| The other {n} wait here until you choose | Line below the title | So many apps wait for a choice |
| {n} {waits\|wait} for your choice, and {m} for the one-time setup | Line below the title | So many apps wait for a choice, and `{m}` others for the one-time setup of their package manager |
| {n} to replace | Counts below the apps | The same as “need a replacement”, where more than five counts stand in one line |
| {n} licences | Counts below the apps | The same as “licences to accept”, where more than five counts stand in one line |
| {n} left for you | Counts below the apps | One count in place of several: so many apps failed, did not get a yes, are without an answer or have a problem |
| {n} ready | Counts below the apps | So many apps are in this state: a run installs it |
| Ready, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| Ready, {n} of {m} | Title of a group in the list | Of `{m}` apps with their place here, `{n}` are still in this state after what the person ticked and answered |
| ready | Below an app, on its card and for a screen reader | A run installs it |
| {n} already here | Counts below the apps | So many apps are in this state: this computer had it before the run, or it is at its place on a network |
| Already here, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| already here | Below an app, on its card and for a screen reader | This computer had it before the run, or it is at its place on a network |
| {n} not checked | Counts below the apps | So many apps are in this state: the look at it failed, and a run tries it all the same |
| Not checked, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| Not checked, {n} of {m} | Title of a group in the list | Of `{m}` apps with their place here, `{n}` are still in this state after what the person ticked and answered |
| not checked | Below an app, on its card and for a screen reader | The look at it failed, and a run tries it all the same |
| {n} to look at first | Counts below the apps | So many apps are in this state: it comes from an unusual source or has a place on a network, and the person did not tick it |
| To look at first, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| To look at first, {n} of {m} | Title of a group in the list | Of `{m}` apps with their place here, `{n}` are still in this state after what the person ticked and answered |
| to look at first | Below an app, on its card and for a screen reader | It comes from an unusual source or has a place on a network, and the person did not tick it |
| {n} {needs\|need} a replacement | Counts below the apps | So many apps are in this state: it can come only as another app, from another source or in part, and the person did not answer yet |
| Need a replacement, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| Need a replacement, {n} of {m} | Title of a group in the list | Of `{m}` apps with their place here, `{n}` are still in this state after what the person ticked and answered |
| needs a replacement | Below an app, on its card and for a screen reader | It can come only as another app, from another source or in part, and the person did not answer yet |
| {n} {licence\|licences} to accept | Counts below the apps | So many apps are in this state: it waits for a yes to its licence |
| Licences to accept, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| Licences to accept, {n} of {m} | Title of a group in the list | Of `{m}` apps with their place here, `{n}` are still in this state after what the person ticked and answered |
| licence to accept | Below an app, on its card and for a screen reader | It waits for a yes to its licence |
| {n} {needs\|need} the one-time setup | Counts below the apps | So many apps are in this state: its package manager must be set up once on this computer. A run does that after a yes, or the person does it in a terminal |
| Need the one-time setup, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| Need the one-time setup, {n} of {m} | Title of a group in the list | Of `{m}` apps with their place here, `{n}` are still in this state after what the person ticked and answered |
| needs the one-time setup | Below an app, on its card and for a screen reader | Its package manager must be set up once on this computer. A run does that after a yes, or the person does it in a terminal |
| {n} to get yourself | Counts below the apps | So many apps are in this state: no run installs it, and it stays in the setup |
| Get these yourself, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| Get these yourself, {n} of {m} | Title of a group in the list | Of `{m}` apps with their place here, `{n}` are still in this state after what the person ticked and answered |
| to get yourself | Below an app, on its card and for a screen reader | No run installs it, and it stays in the setup |
| {n} {stays\|stay} behind | Counts below the apps | So many apps are in this state: nothing here can bring it. After a run it is also one that was not known yet, and that the person did not leave out |
| Stay behind, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| stays behind | Below an app, on its card and for a screen reader | Nothing here can bring it. After a run it is also one that was not known yet, and that the person did not leave out |
| {n} not known yet | Counts below the apps | So many apps are in this state: the engine does not say whether it can come here |
| Not known yet, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| not known yet | Below an app, on its card and for a screen reader | The engine does not say whether it can come here |
| {n} turned off | Counts below the apps | So many apps are in this state: the person left it out |
| Turned off, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| turned off | Below an app, on its card and for a screen reader | The person left it out |
| {n} installed | Counts below the apps | So many apps are in this state: the run installed it, and nothing is left to do |
| Installed, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| installed | Below an app, on its card and for a screen reader | The run installed it, and nothing is left to do |
| {n} {needs\|need} a restart | Counts below the apps | So many apps are in this state: it is installed, and it needs a restart of the computer |
| Need a restart, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| needs a restart | Below an app, on its card and for a screen reader | It is installed, and it needs a restart of the computer |
| {n} installed with a problem | Counts below the apps | So many apps are in this state: its installer reported a problem, and the engine found the app here afterwards |
| Installed with a problem, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| installed with a problem | Below an app, on its card and for a screen reader | Its installer reported a problem, and the engine found the app here afterwards |
| {n} didn’t install | Counts below the apps | So many apps are in this state: the run was to install it, and the engine says that this failed |
| Didn’t install, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| didn’t install | Below an app, on its card and for a screen reader | The run was to install it, and the engine says that this failed |
| {n} did not get your yes | Counts below the apps | So many apps are in this state: the run was to install it, and its installer got a no or no answer |
| Did not get your yes, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| did not get your yes | Below an app, on its card and for a screen reader | The run was to install it, and its installer got a no or no answer |
| {n} without an answer | Counts below the apps | So many apps are in this state: the run was to install it, and the engine says nothing of how that ended |
| Without an answer, {n} | Title of a group in the list | So many apps have their place here, and each is in this state |
| without an answer | Below an app, on its card and for a screen reader | The run was to install it, and the engine says nothing of how that ended |
| needs the one-time setup first | Below an app, on its card and for a screen reader | The run does that setup, and then installs the app |
| It could not be installed | Below an app, on its card and for a screen reader | The run was to install it, and the engine names no reason |
| Its installer reported a problem, and the app is here all the same | Below an app, on its card and for a screen reader | Its installer failed, and the engine found the app here afterwards |
| Endstate did not say how this ended | Below an app, on its card and for a screen reader | The run was to install it, and the engine says nothing of it |
| It did not get your yes in Windows | Below an app, on its card and for a screen reader | On Windows: its installer got a no or no answer |
| It did not get your yes | Below an app, on its card and for a screen reader | The same, elsewhere |
| Restart the computer to finish | Below an app, on its card and for a screen reader | It is installed, and needs a restart |
| Install {name} | Tick of an app | With the tick a run installs the app |
| Look for {name} | Tick of an app | With the tick a run looks for the app at its place on a network, and installs nothing |
| Keep {name} in this setup | Tick of an app | No run installs the app. With the tick it stays in the setup |
| Bring back {settings} | Settings, in their box or line | What the switch is about: the settings that this run brings, or all that it can bring while it brings none |
| The ones from {day} | Settings, in their box or line | The switch is off, and the save says when it was made |
| Off until you turn it on | Settings, in their box or line | The switch is off |
| From the save of {day} | Settings, in their box or line | Settings come along, nothing below waits for the person, and the save says when it was made |
| {settings} {waits\|wait} for the one-time setup | Settings, in their box or line | They are ticked, their app needs that setup, and the person did not say yes to it yet |
| Some settings of {name} come along | Settings, in their box or line | The run brings a part of these settings and no others, and the rest waits for the person: their app is open, was never started, or has several versions here |
| The settings of {name} wait for a start of {the app\|these apps} | Settings, in their box or line | These apps have no folder for their settings before their first start, and they are not counted with those that come along |
| Some settings of {name} wait for a start of {the app\|these apps} | Settings, in their box or line | The same, and other settings of the app come along |
| Start {it\|them} once, then set up again | Settings, in their box or line | After one of these two |
| Files for the app{\|s} that the setup calls {name} wait for a start of {the app\|these apps} | Files of the setup, in their box or line | The setup writes files itself for an app that was never started here, and a run writes none of those before |
| The others come along now | Settings, in their box or line | After this, when a part of them is all that the run brings |
| {settings} can’t come along | Settings, in their box or line | The engine cannot bring them back, or their app does not come here, could not be checked, or waits for an answer |
| No settings come along | Settings, in their box or line | The person ticked settings, and the run brings none of them |
| No settings are chosen | Settings, in their box or line | The settings are on, and the person ticked none |
| {n} {other\|others} can’t come along | Settings, in their box or line | The settings of so many apps, and so many settings of the desktop, cannot come, while others can. “See the settings” below has the reason for each |
| Close {name} first, or {its\|their} settings stay as they are | Settings, in their box or line | These apps are open, and the engine writes no settings of an open app |
| Close {name} first, or some of {its\|their} settings stay as they are | Settings, in their box or line | The same, and the run writes the other settings of the app |
| Endstate could not check whether {name} {is\|are} open | Settings, in their box or line | The engine could not read which apps run, so closing one helps nobody |
| Restart the computer and leave {name} closed, then try again | Settings, in their box or line | After this. With more than one app the name is “them” |
| {name} write to the same place, so neither comes along. Leave one out. | Settings, in their box or line | Both are ticked, and the engine writes neither |
| {name}: its files come along. Its app preferences do not, because the app is not in this run. | Settings, in their box or line | The run writes the files of these settings, and its lists leave out their app |
| {settings} {is\|are} ticked, but not in this run | Settings, in their box or line | Their tick stands, and the lists of the run leave them out with their app |
| {settings} {stays\|stay} off until you choose {it\|them} | Settings, in their box or line | They can come, and they or their apps are not ticked |
| Something to know about {settings}. “See the settings” says what. | Settings, in their box or line | More than two of the sentences above are true, so this one stands for them. The list has the reason of each |
| Yours are kept for undo | Settings, in their box or line | Undo brings back everything that the run writes |
| Endstate cannot check that these settings fit the app versions here. It keeps a copy of what it replaces, and Undo brings it back. | Settings, in their box or line | The same, and some of them are plain files, which the engine does not compare with the version of the app |
| Write the files of the setup | Files of the setup, in their box or line | What the switch is about |
| Check the places of the setup | Files of the setup, in their box or line | The same, when the setup writes no file itself and only looks at places on a network |
| This setup writes {n} {file\|files} itself | Files of the setup, in their box or line | So many files of the setup belong to no app |
| It stays out, because the settings of an app go to the same place and come first | Files of the setup, in their box or line | The setup writes one file itself, and the engine leaves its place to an app of the run |
| One of them stays out, because the settings of an app go to the same place and come first | Files of the setup, in their box or line | The same, for one of several files, when the engine does not say its place |
| {name} stays out, because the settings of an app go to the same place and come first | Files of the setup, in their box or line | The same, for one of several files. The note has its whole place |
| {n} of them stay out, because the settings of an app go to the same place and come first | Files of the setup, in their box or line | The same, for so many of them |
| You can choose this once the settings are on | Files of the setup, in their box or line | The settings are off, and the engine writes these files only with settings |
| Yours are kept for undo | Files of the setup, in their box or line | The files come without settings of apps, and Undo brings back what they replace |
| {n} {file\|files} of this setup {was\|were} left out | Files of the setup, in their box or line | The run brought settings, and the person left the box of these files empty |
| Some are for the app that the setup calls “{name}” | Files of the setup, in their box or line | After this, when the setup names an app for a part of them |
| To get {it\|them}, set up again and choose {it\|them} | Files of the setup, in their box or line | Last |
| Settings came back: {names} | Settings, in their box or line | Every ticked setting is here now, and these are new. The list has each of them, with its files |
| The settings were already here | Settings, in their box or line | The same, and all of them were here before |
| What happened to the settings | Settings, in their box or line | Every ticked setting came, and some are no files, files that the setup writes itself, or files that the save does not have, so the list says more |
| What happened to the other settings | Settings, in their box or line | A setting that the person ticked did not come back, and a line has it with its reason. The list has the others |
| {n} {note\|notes} about this setup | Buttons | A quiet button of the result. Its list has what the engine has to say, and the sentence below |
| The settings stayed off. To bring them back, set up again and turn on their switch. | Settings, in their box or line | In that list: some settings could have come, and their switch was off |
| {n} more things to know | Settings, in their box or line | The result has more than two of these lines, so this one stands for all after the first. Its list has each of them |
| Not everything came back: {names} | Settings, in their box or line | There is more than a person reads at once, so one line has the names without those that have a row of their own, and a list the sentences of this table |
| The list says why, and what to do | Settings, in their box or line | After this |
| Endstate did not say whether everything came back: {names} | Settings, in their box or line | The same, when the answer has another word for each of them than the ends of a run |
| Settings of {names} did not come back, because you left {that app\|those apps} out. To bring them back, set up again with {it\|those apps}. | Settings, in their box or line | They were ticked, and their app had no tick |
| Settings of {names} did not come back, because {its app was\|their apps were} not in this run | Settings, in their box or line | They were ticked, the lists of the run left them out, and the engine names no app of them that has a box |
| To bring them back, set up again with every app | Settings, in their box or line | After this, when an app had no tick |
| Some settings of {names} did not come back, because {its app was\|their apps were} not in this run | Settings, in their box or line | The run wrote the files of these settings. The rest does not come without the app |
| Settings of {names} did not come back, because Endstate did not find {that app\|those apps} here. Install {it\|them}, start {it\|them} once, then set up again. | Settings, in their box or line | They were ticked, and their app is not on this computer after the run |
| Some settings of {names} did not come back, because Endstate did not find {that app\|those apps} here. Install {it\|them}, start {it\|them} once, then set up again. | Settings, in their box or line | The same, and the run wrote their files |
| Settings of {names} did not come back, because Endstate did not find where they go. Set up again to try once more. | Settings, in their box or line | Their app is here, and the engine did not find where the settings go |
| Settings of {names} did not come back, because {its app\|their apps} could not be installed. Try installing {it\|them} again. | Settings, in their box or line | The app failed to install, and its settings need it |
| Some settings of {names} did not come back, because {its app\|their apps} could not be installed. Try installing {it\|them} again. | Settings, in their box or line | The same, and part of the settings came back without the app |
| Settings of {names} did not come back | Settings, in their box or line | They were ticked, and nothing of them came. The reason comes next, and then what to do |
| Some settings of {names} did not come back | Settings, in their box or line | The same, and another part of them came, or stayed out for a reason of its own |
| Files for the app that the setup calls “{name}” did not come back | Settings, in their box or line | The setup writes them itself, the person ticked that, and none of them came. The reason comes next, and then what to do |
| Some files for the app that the setup calls “{name}” did not come back | Settings, in their box or line | The same, and others of them came |
| {files} did not come back | Settings, in their box or line | The setup writes these files itself, and names no app for them |
| Endstate could not write {files} | Settings, in their box or line | In the smaller line below: these files of the app did not take their place. The others are there |
| Endstate could not write {it\|them} | Settings, in their box or line | The same, for files that belong to no app |
| Endstate could not write all their files | Settings, in their box or line | The same, for more than one app. The list has the files of each |
| The save does not have {files} | Settings, in their box or line | In the smaller line below: the setup needs these files, and the save came without them |
| Use another save, or make a new one | Settings, in their box or line | What to do about them |
| The save does not have {it\|them}. Use another save, or make a new one. | Settings, in their box or line | The same, for files that belong to no app, also when the setup can go without them |
| The save does not have these files. Use another save, or make a new one. | Settings, in their box or line | The reason: the save has none of the files of these settings |
| Endstate did not say whether the settings of {names} came back. Look at them in the app. | Settings, in their box or line | They were ticked, and the answer has another word for them than the ends of a run |
| Close the app, then try again | Settings, in their box or line | The reason: the app was open |
| The settings of an app of this setup go to the same place, and they come first | Settings, in their box or line | The reason for a file that the setup writes itself: the engine leaves the place to the app. The list has the sentence of the engine |
| Another part of this setup writes to the same place, and Endstate writes neither | Settings, in their box or line | The same, and no app is in the way: something else that the setup writes itself goes there |
| Its settings can come back only after a start of the app. Start it once, then set up again. | Settings, in their box or line | The reason: the app has no folder for them before its first start, writes over them then, or has a settings file that Endstate cannot read |
| Their settings can come back only after a start of these apps. Start them once, then set up again. | Settings, in their box or line | The same, for more than one app |
| This version of Endstate cannot put these settings back here | Settings, in their box or line | The reason: they need a way of writing that this system or this version does not have |
| Another part of this setup writes the same files. Set up again and leave one of them out. | Settings, in their box or line | The reason: the engine writes neither of the two |
| Endstate could not write all the files | Settings, in their box or line | The reason: the engine stopped at them |
| Endstate could not apply or verify this setting | Settings, in their box or line | The reason: an app preference did not take its value |
| Endstate put back what was there before | Settings, in their box or line | After the reason, when the engine undid what it had begun |
| Endstate could not put back what was there before, so look at them in the app | Settings, in their box or line | After the reason, when the engine could not undo it |
| Set up again to try once more | Settings, in their box or line | Last, when nothing else can be done |
| If that does not help, use another save | Settings, in their box or line | After this, for files. The list has what the engine says of each |
| The list says why | Settings, in their box or line | In the smaller line below: the engine has a sentence about these files, for example that a program has one open |
| Select all apps | Buttons | Only the files of the setup are ticked, and the engine writes those only together with an app or with settings |
| Install {n} {app\|apps} | Buttons | A press installs so many apps. An app that nobody could look at is one of them |
| Set it up | Buttons | A ticked app needs the one-time setup of its package manager, and the run has something else to do. This is the yes, and the main button then does it |
| Leave that app out | Buttons | The same. It takes the tick of the app away |
| Leave these apps out | Buttons | The same, for more than one |
| Do the one-time setup | Buttons | Only some settings need that setup, and the run has nothing else to do |
| See the settings | Buttons | The settings have a box. It opens the list of them, each with its own tick |
| See the files | Buttons | The files that the setup writes itself have a box. It opens the list of them |
| See the places | Buttons | The same, when the setup only looks at places on a network |
| Bring back the settings | Buttons | A press installs no app, and brings settings |
| Bring back some settings | Buttons | The same, when the run brings only a part of the settings of each app |
| Write the files | Buttons | A press only writes the files of the setup |
| Look for {n} {app\|apps} | Buttons | A press only looks at the places of so many apps on a network |
| Check again | Buttons | The look failed at an app, or found one open whose settings are to come |
| Choose {n} {replacement\|replacements} | Buttons | So many apps need a choice and have no answer |
| Start the choices again | Buttons | The person took or left something of a choice |
| Let Endstate choose | Buttons | More than one app needs a choice |
| Go through {n} {licence\|licences} | Buttons | So many licences wait for a yes, and no app needs a choice |
| Look at {n} {app\|apps} | Buttons | So many apps from an unusual place wait for a tick. Nothing is known to be ready, and no app needs an answer |
| Done | Buttons | Nothing is left to do or to choose here, or a run ended |
| Later | Buttons | Apps wait for a choice, and the person can leave them for now |
| Check it | Buttons | The engine can check this run |
| Undo this setup | Buttons | The engine can take back what this run changed, or may have changed |
| Undo the settings | Buttons | The engine can put back the settings of this run, and no app |
| Try again | Left for you | Beside an app that failed, and beside settings that are not in and that another try can bring |
| Ask again | Left for you | Beside an app that got a no |
| Check again | Left for you | Beside an app that the person installs with the administrator password |
| Put settings in | Left for you | Beside an app that has to start once before its settings can go in |
| {name}: It was open, so its settings did not come back. Close it first | Left for you | The app was open, so the engine left its settings as they are |
| {name}: It was open, so some of its settings did not come back. Close it first | Left for you | The same, and another part of them came |
| {name}: Open it once and close it. Then put its settings in | Left for you | The app has no place for its settings before its first start |
| {name}: Open it once and close it. Then put some of its settings in | Left for you | The same, and another part of them came |
| {name}: Its settings are not in | Left for you | They were ticked, and nothing of them came. The reason comes next |
| {name}: Some of its settings are not in | Left for you | The same, and another part of them came |
| Close the app | Left for you | The reason: the app was open |
| Endstate could not apply or verify this setting | Left for you | The reason: an app preference did not take its value |
| Endstate could not write all the files | Left for you | The reason: the engine stopped at them |
| Endstate put back what was there before | Left for you | After the reason, when the engine undid what it had begun |
| Endstate could not put back what was there before, so look at them in the app | Left for you | After the reason, when the engine could not undo it |
| Another part of this setup writes the same files | Left for you | The reason: the engine writes neither of the two |
| Set up again and leave one of them out | Left for you | After this. The same again cannot help, so the row has no button for it |
| {name}: Keep this save: it has files of this app that a setup does not bring back | Left for you | The save has files of one app that no setup puts back. For more apps a line says it, with their list |
| Settings of {n} {app\|apps} stay in the save | Settings, in their box or line | Before a run, with an engine that can write them into a folder: so many apps have settings that do not come to this computer. An app that could not be installed counts |
| Keep this save: settings of {n} {app\|apps} stay in it | Settings, in their box or line | The same, after a run. This line never stands behind “more things to know” |
| Some settings stay in the save | Settings, in their box or line | Before the engine has given the list, or when it could not |
| Keep this save: some settings stay in it | Settings, in their box or line | The same, after a run |
| Keep this save: some settings of {name} stay in it | Settings, in their box or line | The same, for one app |
| Endstate could not check whether settings stay in the save | Settings, in their box or line | Endstate could not ask which programs are here, and nothing else is known to stay |
| Keep this save: Endstate could not check whether settings stay in it | Settings, in their box or line | The same, after a run |
| Show {n} more for you | Buttons | So many more rows are left for the person |
| Carry on with {n} {app\|apps} | Buttons | The run stopped. The same setup starts again, and so many of its apps are not here yet |
| Carry on | Buttons | The same, when all its apps are here |
| See what happened | Buttons | It opens the reason, what can be undone, and the steps |
| Undo changes | Buttons | It leads to the page that looks at every setup |
| Back to your choices | Buttons | It looks at the computer again and shows the ticks |
| Go on without the settings | Buttons | The same, with the settings turned off, and with them the files of the setup |
| Choose another save | Buttons | It leaves this setup |
| The apps stay, and you can remove them in the Windows settings | Above the buttons after a run | On Windows: this run installed an app |
| Nothing was installed, so there is nothing to undo | Above the buttons after a run | This run changed nothing |
| No app was installed, so there is none to undo. The one-time setup stays on this computer. | Above the buttons after a run | The one-time setup worked, and this run changed nothing else |
| No app was installed, so there is none to undo | Above the buttons after a run | The one-time setup stopped, and this run changed nothing else |
| “Undo changes”, on the page with your saves, shows what can go back | Above the buttons after a run | Not on Windows: the run has no name to undo it by, or nobody knows how it ended |
| “Undo changes”, on the page with your saves, shows what can go back. Apps stay, and you can remove them in the Windows settings. | Above the buttons after a run | On Windows: nobody knows how a part of the run ended, and there is no undo here |
| A part of it may be done | Above the buttons after a run | Behind “See what happened”: the run ended with an error and without an answer |
| “Undo changes” shows what can go back | Above the buttons after a run | After this, when the page has that button |
| “Undo changes” shows what can go back. Apps stay, and you can remove them in the Windows settings. | Above the buttons after a run | The same, on Windows |

<!-- /setup-sentences -->

**After every real setup of more than one app** this line stands once, below the buttons: “Not in a save: documents, photos, mail, browser bookmarks, browser passwords and app licences. Copy them before you erase the old computer”.

#### Settings compatibility (setup preview and results)

The engine returns one `configResolutions[]` row for each captured config set.
A long profile returns dozens of rows that carry the same engine label and say
nothing the person can act on. The GUI shows a card only for a row that needs
the person, and folds the other rows into one quiet line. It decides from
`resolution`, `reason` and `status`, never from message text. The preview and
the results use the same rule, and so does the live list while Apply runs
(`src/lib/config-resolution-fold.ts`).

| Row | Shown as |
|-----|----------|
| `migrate`, `incompatible` | A card |
| Any row with status `failed`, `rolled_back` or `rollback_failed` | A card |
| Any row, of any kind, whose `reason` is set and is not `target_not_detected`, `already_up_to_date`, `restore_filtered` or `restore_not_enabled` (this includes a new reason) | A card |
| `unknown` with no `reason` | A card |
| `legacy_unverified` with no `reason`, or one of the four reasons above | The quiet line |
| `unknown` with one of the four reasons above | The quiet line |
| `direct` with no `reason`, or one of the four reasons above | One muted line while Apply runs. In the result, the app stands in the list of what came back |

That is the rule for the live list and for the results. **Before a run** each app
stands once in the settings, with its tick. What the table calls a card is there
a line below the name of the app, a “Compatible” line is absent, and the quiet
line stays as it is. The names stand in no other part of the list, except behind
“Configuration details”.

A `remediation` that is a command for a terminal is never shown as advice. The
row says what a person does instead:

| `reason`, or what the engine says | On the row before a run | In the result |
|-----|-----|-----|
| Several saved versions can go into a folder | A question with the versions as answers: “Which saved version comes back?”, or “Which saved version goes to version 6.0 here?” | “Notes: the settings of version 5.1 came back. Those of version 4.2 are still in the save.” |
| `ambiguous_target_instance` | “Which version here gets these settings?”, with an empty field | “Several versions of the app are here. Set up again and choose a version.” |
| `only_another_folder_fits` | The same question | “They fit only the folder of another version of the app. Set up again and choose a version.” |
| `target_collision` between two copies of one saved version | The question which copy comes back, with an empty field | “The save has several copies of one version of them, and none was chosen. Set up again and choose a version.” |
| `first_start_needed`, `app_migration_pending` | “Its settings can come back only after a start of the app. Start it once, then set up again.” With `installedWithoutFolder` the first sentence is “Version 6.0.3 is installed and has no folder for its settings yet” | “Its settings can come back only after a start of the app. Start it once, then set up again.” When its installation failed, try installing it again first. |
| `app_not_in_setup` | “This setup does not install the app, and it is not on this computer. Install it, start it once, then set up again.” | The same when the app is absent and its installation did not fail. When it failed, try installing it again. When it is here and no place was found, try setup again. |
| `mapped_target_not_detected`, `mapped_target_incompatible` | “The version of the app that you chose is not here”, or “They do not fit the version of the app that you chose” | The same, with “Set up again and choose another version” |
| `folderVersion` | “The settings of version 5.1 go into the folder of version 6.0. Some options may not carry over.” | “Notes: the settings of version 5.1 are in the folder of version 6.0. Some options may not carry over.” |
| `installedWithoutFolder` | “Version 6.0.3 is installed and has no folder for its settings yet. Start it once, then set up again.” | The same |
| `unfilledFolders[]` | “The folder of version 6.0 here gets nothing”, with “because no saved version can go there” when none fits | “Notes: the folder of version 6.0 here got nothing” |

When a person installs without the one-time setup and the run skips
settings that need an app left out by that choice, the result says
“Some settings stayed in the save.” Before the run the list of the settings
says on the row of such an app “Waits for the one-time setup”.

In the result each of these facts has a line of its own, as long as the result
has no more than two lines below the apps. For more than one app the line
counts the apps that it is about, and “See them” names each:

| Fact | The line for two apps |
|-----|-----|
| Another version is still in the save | “2 apps have several versions of their settings” |
| The folder is of another version | “The settings of 2 apps are in a folder of another version. Some options may not carry over.” |
| The installed version has no folder | “2 apps have no folder yet for the settings of their installed version. Start them once, then set up again.” |
| A folder got nothing | “2 apps have a folder here that did not get all settings” |
| The engine advises something for settings that came | “There is something to do for the settings of 2 apps”. For one app, its `remediation` word for word |

What did not come back stands first, and nowhere else. The line begins with the
app and what to do. The files stand below it in a smaller line, for example
“Endstate could not write “b.conf” and “c.conf””. “What happened to the other
settings” has the list of the others by app: “The settings came back”,
““a.conf” came back” or ““d.conf” was already here”. An app of which the first
line says a loss has “A part of the settings came back”. Apps of which it says the
same single thing stand together in one line. It has no status words in
capitals, and nothing that another line says already. Every file with its status
stands there only with “Show details” on.

With more lines than that, one line stands for what did not come back, and one
for the versions. If there is still more, such as notes or files that the setup
writes itself, the first line stays and one line stands for all the others. The
lists behind them have every fact and every reason:

| Line | Below it |
|-----|-----|
| “Not everything came back: Notes and 2 others” | “The list says why, and what to do” |
| “Something to know about the settings of 3 apps” | “Start Notes once, then set up again”, or “To choose a version yourself, set up again” |
| “3 more things to know” | What they are about, for example “Versions of settings, files this setup writes itself, settings” |

Before the run, up to two sentences beside the switch say what the settings of
some apps wait for, for example “Start Notes once, then set up again, or its
settings stay as they are”. With more, one sentence stands for all: “Something
to know about the settings of 4 apps. “See them” says what.” The list has the
reason on the row of each app.

The engine reports some failures only as a `reason` on the row, for example
`target_collision`, `app_running`, `backup_failed` or `journal_intent_failed`,
with no terminal status that says “failed” and no later event. Reading the
reason for every kind keeps those rows out of the quiet line and out of the
“Compatible” line.

- **The quiet line is the compatibility notice before Apply.** It shows without
  opening any disclosure. It reads “Compatibility not checked for 40 app
  settings and 7 Windows settings. They carry no version, so Endstate
  cannot tell whether they fit here.” The counts come from the distinct modules
  in the folded rows, named by group as in the counts above. The second sentence
  claims only what holds:
  “They carry no version…” when every folded row is `legacy_unverified`,
  “N of them carry no version…” when only some are, and no second sentence when
  none is. The engine gives that kind to every setting without a version, also in
  a save of today, so no sentence calls them old. The line is calm and muted,
  never a warning or a card
  (`ux-guardrails.md`, “Treating Normal Outcomes as Errors”).
- **The choice to restore settings is the consent.** It checks the settings of
  every app that the engine can bring back. When one of the checked modules is
  `legacy_unverified`, the line below the choice reads “Endstate cannot check
  that these settings fit the app versions here. It keeps a copy of what it
  replaces, and Undo brings it back.” Otherwise it reads “Settings are backed up
  first, and Undo brings them back”. While the run also writes something that
  Undo does not bring back, the last part of both becomes “Undo does not bring
  back everything.” The items are in a list behind a button, so the line of each
  list that has one leads to it with the words of its button: “‘See them’ says
  what.” The rows of these items say it. The settings of an app can be such an
  item too: they stand in the group “Also part of these settings”, without a box
  of their own.
- **The section has no heading.** When no row needs the person, the section is
  that one line. When every row needs the person, the section is the cards.
- **Details (preview and results).** With Show details on, the line has a
  “Configuration details” disclosure. It shows each engine label once, each
  engine message once with its remediation, and under each message the settings
  it covers, each with its status and portable provenance. No label or message
  repeats.
- **A failed `direct` row is a card.** A failure is never a quiet confirmation.
- **The live list while Apply runs.** Each `config-resolution` stream event that
  needs the person keeps its row, and every `config-migration` event stays a row.
  The other events fold into one quiet line, counted from the events seen so far,
  with the same copy. This list shows the line alone: it has no details
  disclosure, and the preview and the results keep each folded row's engine copy.
  A stream event carries no status, because the engine emits it before it
  changes the set, so the rule decides from `resolution` and `reason`. The list
  element stays mounted and polite, even when empty, so the first row that
  needs the person is announced. The quiet line sits outside it, so a screen
  reader does not announce each count change.

#### Produced-artifact completion line

The capture `artifact` event (the saved profile bundle) renders as a distinct,
muted completion line — **SAVED** · “Saved profile bundle”, with the engine
artifact filename as secondary text and the full path in a hover title. It is
**not** an app-style status row and must never read as “DETECTED Manifest”.
Artifact visibility is required (the produced artifact is always surfaced).

---

## Critical Semantic Distinctions

### 1. MISSING vs FAILED (Verify Phase)

**MUST rule:**
- `verify` + `status=failed` + `reason=missing` → **MISSING** (warn, yellow)
- `verify` + `status=failed` + other reason → **FAILED** (error, red)

**Rationale:** Missing apps are not errors—they need installation. Only show red for real verification failures.

**Example:**
```json
{"event":"item","phase":"verify","id":"App.Id","status":"failed","reason":"missing","message":"Missing - not installed"}
```
→ UI displays: **MISSING** (yellow), not FAILED (red)

### 2. CANCELLED vs FAILED (Apply Phase)

**MUST rule:**
- `apply` + `status=skipped` + `reason=user_denied` → **CANCELLED** (warn, yellow)
- `apply` + `status=failed` + `reason=install_failed` → **FAILED** (error, red)

**Rationale:** User cancellation is not a failure—it's intentional. Only show red for real install failures.

**Caveat:** `user_denied` detection is **heuristic and unreliable**. Winget provides no standardized exit code. Some user cancellations may be misclassified as `install_failed`.

**Example:**
```json
{"event":"item","phase":"apply","id":"App.Id","status":"skipped","reason":"user_denied","message":"User cancelled installation"}
```
→ UI displays: **CANCELLED** (yellow), not FAILED (red)

### 3. PRESENT vs CONFIRMED

**MUST rule:**
- `apply` + `present` → **PRESENT** / "Already present"
- `verify` + `present` → **CONFIRMED** / "Confirmed"

**Rationale:** Different phases use different language for the same underlying state.
- APPLY: "Already present" = no action needed (muted: nothing changed)
- VERIFY: "Confirmed" = verified installed (success)

### 4. INSTALLED vs CONFIRMED

**MUST rule:**
- **INSTALLED** = app was installed **this run** (apply phase)
- **CONFIRMED** = app is verified present (verify phase)

**Never use "Installed" to mean "verified present".** These are distinct concepts.

### 5. Undo Results

**MUST rules:**
- `undoResult` in `src/lib/undo-result.ts` writes the whole result of an undo: the title and one sentence for each fact. No screen derives a title or a result sentence of its own.
- The result states what the undo did, as the live answers say it. No title is "Undone". Only below “Back to how it was” stands the time of the setup, after an undo from the history or from its own result: “As it was before today, 21:41”.
- Each fact copies one field of the engine's live answer. A preview, the setup's own result or the path of a copy never proves that something went back. Only the note on the files of Home Manager comes from the setup's own result, or from the engine's history (`generations`) for an older setup.
- What the engine skipped is a line with the name of its app and “Left as it is” below it, once for all its files. When other settings of that app went back, the line says “Its other settings stay as they are”. The name comes from what Endstate wrote down about the setup. Without it, the line has the name of the file or setting. The engine gives one reason for all of them, so the result gives none. A file where the setup wrote nothing, because the save has none for it or it was the same already, gets no line: nothing of the setup can stay there.
- No path begins with the prefix of Windows for long paths (`\\?\`).
- An undo that has no part for apps says so. On Windows it names Windows Settings as the way to remove an app. On Linux and macOS it names Undo changes on the page with the saves.
- What went back is a line with what happened below it: “71 apps”, “Removed” and “Settings of 5 apps”, “Put back”. Neither says “Checked”, because nothing looks again.
- An app that is still here has a line with its icon and the reason that the engine gave, or “It could not be removed”. Below the title stands “1 app is still here”.
- “Try again” looks once more at what is left and asks before it removes anything. It stands at the app when nothing else is left, and with the other buttons when more is.
- What waits of another setup is a fact with its owner. It never changes the title.
- “Back to how it was” needs every entry of that one run to be `reverted`, or `skip` for one left untouched, no text in the field `warning`, no warning in the list beside those that speak of nothing left, and no note of the engine at an entry that went back. A status or a warning that the app does not know gives “Partly undone”.
- The field `warning` of a rollback counts like the list `warnings`. One text is known: the engine sends it after every removal through a package manager that takes back no run by itself. It gives “The apps are back to how they were”, and the page says “Some apps bring other parts along, and those can stay on this computer. Endstate keeps no list of them.” Any other text there, also one with that text in it, is shown word for word and gives “Partly undone”.
- An entry with a state that the app does not know says “1 setting may not have gone back” or “1 app preference may not have gone back”. What the engine notes at an entry that went back is shown with the name of the file. Such a note gives “Partly undone”, except for a folder that stays because it holds other files.
- When nothing says whether the setup also put back settings or files, the result says “If the setup also put back settings or files, they are not part of this undo”.
- A preview never says that files stay while it offers to put them back.
- An undo from the history or from the result of a setup asks “Undo the setup from desktop?”, or “Undo the settings from desktop?” on Windows. Without the name of the save it asks “Undo this setup?”. The name of the save has no ending of a file, as in the history, and stands in one line when it fits in one. With a long name the title is smaller.
- The page before an undo has one line for each part: “71 apps”, “Added by this setup. They leave”; “Settings of 5 apps”, “Go back to how they were before the setup. What you changed since is then only in a backup”, with the files behind “Show the files”; and “Your other apps”, or “Your apps” when only settings go back, “Stay on this computer”. Where no file of a setup names the app of each setting, it says “5 settings”. Below the title stands “Its apps leave, and settings go back”.
- It says “Your documents and photos”, “Not touched” only when each file or setting that goes back is in a place where apps keep their settings (`areSettingsPlaces`). A setup can also bring files of the person, and an undo takes those back too.
- While an undo runs, the page shows its apps dim, in the places that they had, and what the undo does: “Undoing the setup from desktop”, “Apps leave, and settings go back”. It has no count and no app at work, because the engine names neither.
- On a Mac, a setup that brings an app of Homebrew says before: “Homebrew may ask for the password of this Mac”, “It is the password you log in with, and Endstate does not see it. You can skip an app”. It promises no number of questions. An app that did not get it says “It needed the password of this Mac and did not get it”, with “Ask again”.
- On a Mac, an undo that can remove an app of Homebrew says before: “Homebrew may ask for the password of this Mac”, “Endstate does not see it. Without it, parts of an app can stay, and the app may not open any more”.
- The confirmation of an undo says “This undo does not bring back what Home Manager replaced” when the setup's own result or the engine's history says that the setup activated a Home Manager configuration. When neither says so, the confirmation does not mention Home Manager.
- An undo page is about one run of the engine. Its offer, its title and its rows come from the engine's answers about that run alone.
- The result of a setup with one run opens the undo of that run, and “Done” goes back to the result. With more runs, or with one that gave no answer, its button is “Undo changes” and opens the page that looks at every setup. “Done” there looks again, and goes back to the result when the engine names nothing more of this setup. After an undo that the history began, “Done” leads to the history. After any other undo of the setup on screen, “See it in History” opens it. After an undo that changed something, the page has no Back, unless settings still wait on it. Before the undo, “Cancel” and Back go to the page that the person came from.
- From the moment a live undo starts, whatever comes of it, the result says “You started an undo since, so this may no longer be true. “Undo changes” shows what can still go back.” It offers “Undo changes” then, and no undo of its own. A look or a preview never does this. After a run without an answer it says “One run of this setup ended without an answer, so this may no longer be true”.
- Every new look and every new run keeps the result behind it, until a run has a result of its own. Back leads to it, and so does the end of an undo that was opened over a review of that setup.
- No sentence about an undo counts the runs of a setup. “Undo changes” does not say that more runs of a setup can be behind the one that it shows, and never says that this was all.
- With nothing left, “Undo changes” says “Endstate has nothing of a setup to take back”. On Windows it says “Endstate has no settings of a setup to put back. Apps that a setup installed stay, and you can remove them in the Windows settings.”
- A sentence names a setup as the owner of a setting only when the entry or the answer names a run.
- An error keeps the engine's message word for word. The facts beside it still say what went back.
- The next step of a setting that waits leaves out the sentence of the engine that names an option of its command line. "Go on" passes such a setup here.

**Rationale:** The engine lists what it did, what waits and what it kept in separate fields. A sentence that combines them can claim more than the answer shows.

---

## Real-World Examples

### Example 1: Verify Missing App

**Engine event:**
```json
{"version":1,"runId":"verify-123","timestamp":"2025-01-05T01:00:00Z","event":"item","id":"Notepad++.Notepad++","driver":"winget","status":"failed","reason":"missing","message":"Missing - not installed"}
```

**GUI displays:**
- Label: **MISSING**
- Color: Yellow (warn)
- Long label: "Missing"
- User meaning: App not installed, needs action

### Example 2: Verify Present App

**Engine event:**
```json
{"version":1,"runId":"verify-123","timestamp":"2025-01-05T01:00:01Z","event":"item","id":"Microsoft.VisualStudioCode","driver":"winget","status":"present","reason":null,"message":"Verified installed"}
```

**GUI displays:**
- Label: **CONFIRMED**
- Color: Green (success)
- Long label: "Confirmed"
- User meaning: App is installed

### Example 3: Apply Install Failure

**Engine event:**
```json
{"version":1,"runId":"apply-456","timestamp":"2025-01-05T01:05:00Z","event":"item","id":"Some.Package","driver":"winget","status":"failed","reason":"install_failed","message":"Installation failed: network error"}
```

**GUI displays:**
- Label: **FAILED**
- Color: Red (error)
- Long label: "Failed"
- User meaning: Real install failure

---

## A Save from Online Without Some of Its Files

A computer cannot take a file whose name its system does not allow. The words are in `leftOutText()` in
`src/lib/cloud-save.ts`: “This computer could not take {names} from the save, because of {its name|their names}.
{It is|They are} still in the save online.” It names five files at most, then “and 2 more”. The message is a warning
and stays until the person closes it. The restore wizard says “Restored in part.” above it, never “Restore
complete.”. When none of the files can come, the same words stand in place of the error.

---

## What a Save Can Lack

A save can say what Endstate could not read when it was made (`unread` of `plan` and `apply`). The setup has one line
for it, before it starts and in its result: “Endstate could not read all of Winget when it made this save, so some apps
can be missing”, or “Some apps or settings may be missing from this save”. No count stands there: one place can mean
one app or most of them. The list begins with what to do while the old computer is there, and names each app, the
settings of an app, and each place with apps. The words are in `src/lib/save-unread.ts`.

`unmatchedUninstallEntries` has no words: such an entry can belong to an app that is in the save.

## Files That a Save Only Keeps

Some files are in a save for the person alone: a setup never uses them. The engine names them in
`configModules[].keptOnly`. The card of the app has the switch **Keep a copy of files that a setup does not bring
back**. With it on, the line below it is “They stay in the save, only for you”, and the sentence of the engine stands at
the end of the card. The switch is on at the start of each save, so that nobody loses the
files by an earlier choice. A daily check with an upload makes its own save, which can still have them, and the card says so
when the switch is off. Without these files a save still counts as the whole computer, and the receipt says that they were left out.

The result of a setup names them after every run, also after one without settings: “Keep this save: it has files of
MSI Afterburner that a setup does not bring back”. A person who throws the save away loses them.

## Settings That Stay in the Save

Settings of a program stay in the save when they have no place on this computer, when the program could not be
installed, when the person has to get it alone and has not, or when Endstate does not find it after the setup. What the
person left out, and what the switch for the settings brings back, is not among them. With the switch off, the line has
the note “The settings stayed off. To bring them back, set up again and turn on their switch”.

- **The line** stands on the page before a run (“Settings of 5 apps stay in the save”) and after it (“Keep this save:
  settings of 5 apps stay in it”), never behind “more things to know”. It has no number until the engine has given the
  list (“Some settings stay in the save”). The list, the number and the folder are one answer of the engine.
- **The list** is “What stays in the save”. Each app stands there once, with how much it is and why it stays. When
  Endstate could not ask which programs are here, it says “Endstate could not check which apps are on this computer”,
  “Settings of more apps can stay in the save”, with “Check again”. When nothing else is known to stay, the line
  says “Endstate could not check whether settings stay in the save”, and the list “Settings can stay in the save”.
- **The button** is “Put them in a folder”. Its question is “Put these settings in a folder?”: “These files open without
  a password and can hold private data”, or for a save with a password “Your save has a password, but these files open
  without one and can hold private data”. It names the apps with a login, those that can have one, and those of which
  Endstate knows of none “but cannot be sure”. No app is called safe. It ends with “A guide in the folder, READ ME.txt,
  says where each file was” and “Read the files before you give them to another person or to an online assistant”.
- **After it** stands “In “Settings from desk” in your home folder”, how much it is, “To take it all back, delete the
  folder”, and “Open the folder”.
- **The question before a save is deleted** says “This save can be the only copy of settings that are not on this
  computer.” for each save, also one with a password, one that is only online, and an older one that lies unpacked in a
  folder. It has no number, and the engine is not asked. A plain list of apps does not have the sentence.

On the computer that made the save, Endstate does not know the next system. It cannot name these programs there.

## Extensions and Tools

A person adds extensions to an editor, and command-line tools with npm, pipx, uv, Cargo, Go or .NET. The engine gives one
row for each (`additions`), and the words are in `src/lib/additions.ts`. All of them together are **extensions and tools**;
a count of one kind says “extensions” or “tools”. They are never counted as apps.

| Where | What it says |
|-------|--------------|
| The card of an editor | “Extensions: 3 in this save”, unless a switch on the card says it |
| The receipt | “12 apps, 9 with settings and 24 extensions and tools” |
| The line on the set-up page | “Install 24 extensions and tools”, with a switch. Below it “2 are left out”, “5 tools stay off until you choose them” or “3 more are left for you” |
| The line when only tools can come, and none has a tick | “5 tools stay off until you choose them”, without a switch |
| The same line, first below its title, with or without a switch | “Take them only from a save you trust”, and then the rest. The app cannot tell whose save it is, and the ticks are set at first |
| Before a setup on Windows, when a chosen one is in the run | “An undo leaves apps, extensions and tools here.”, with only the kinds that are chosen. It follows the other words about undo in the box of the settings or of the files of the setup. Without those it stands in the line of the extensions and tools |
| The button for the list | “See the extensions and tools” |
| The top of the list | “They come from their makers, not from Endstate, and can do whatever you can do on this computer. Each comes in its newest version.” |
| The tools of npm, pipx and uv in the list (`shop_not_asked`) | A group of their own with no tick at first, and “Tick all” for all of them. Beside it “Their names go to the public shop (npm or PyPI), and one of them can be private.” |
| The card of an editor on the set-up page | “Install its 3 extensions”, with a switch |
| The run | “{name}” in one line, cut with “…” when it is long, and below it “Extensions and tools” |
| The result | “24 extensions and tools installed”. One has its name, as everywhere outside a switch or a button that installs: “example-lint 1.2.0 installed” |
| What stayed off, in the result | “5 tools stayed off”, which opens the names: “You did not choose them. To install them, set up again and choose them.” |
| The set-up page, for those whose app is left out | “4 extensions need Visual Studio Code” |
| One whose app is not in the setup | “They need Node.js, and this setup does not install that.” |
| An editor that the look before the run did not find | “Endstate did not find Visual Studio Code before this setup. Once it is here, set up again and they come too.” |
| The undo | “2 tools. Added by this setup. They leave: {names}”, and then “Removed: {names}”. One that stays has its reason |
| The history | One line for each: “{name}”, “Installed with npm” or “Installed in Visual Studio Code”. Only apps have an icon there |
| Windows, which has no undo of a run | “The extensions and tools stay too” |

“Left for you” has one row for each reason, and the names stand behind “See them”. A row about one has its name as the title, and “See it”:

| Reason | What the row says |
|--------|-------------------|
| `other_source`, `unknown_source`, `no_version` | “Endstate can’t tell that they came from the public shop. Install them from where you had them.” |
| `not_confirmed` | “The public shop does not have them in the saved version, so they can be something else there. Install them from where you had them.” |
| `shop_no_answer` | “The public shop did not answer, so Endstate did not install them. Set up again later.” |
| `not_installed_by_endstate` | “Endstate does not install them. You install them yourself.” |
| `waiting_for_app` | “Cargo is not here yet. Once it is, set up again and they come too.” |
| `no_tool` | “Cargo is not on this computer, and this setup does not bring it.” |
| `not_in_shop` | “The public shop does not have them for this computer.” |
| `refused` | “Their names have a form that Endstate does not accept, so it does nothing with them.” |
| `failed` | “Could not be installed. Set up again to try them once more.” |

## Start Screen

### The daily check and the uploads

The start screen reports the last daily check below the doors, from the engine's `schedule status` document
alone. The mapping is `scheduleNotices()` in `src/lib/schedule-notices.ts`. The GUI computes no changes.

The check, what it found and the upload are separate facts. **MUST rule:** each has its own line, and none hides another.

| Fact | Condition (from `schedule status`) | Line | Color | Button |
|------|------------------------------------|------|-------|--------|
| Check | `lastRun.status` is `failed`, or the last run recorded an `error` | "The daily check did not finish" | warn (amber) | Open Settings |
| Changes | `lastRun.verify` counts failures, and the run did not fail | "The daily check found 3 changes" | warn (amber) | "See them" opens Manage. Without that door, "Save this computer" |
| Check | `lastRun.status` is `running` or an unknown word | "The daily check is running", and no other line, because earlier results no longer count | muted (gray) | |
| Upload | pending upload with no more specific outcome | "Upload pending" | muted (gray) | |
| Upload | outcome `auth_required` | "Sign in to upload your save", or "Sign in to upload 2 saves" | warn (amber) | Sign in |
| Upload | outcome `subscription_required` | "Subscription required to upload" for Endstate Cloud; otherwise that the service restricts the upload | warn (amber) | Open backup |
| Upload | outcome `setup_required` | "Open Endstate Cloud and save your first Cloud version" for Endstate Cloud; otherwise that the service needs a first version | warn (amber) | Open backup |
| Upload | outcome `upload_uncertain` | The service may have saved the version; check it, or save a new one manually. Automatic retry is paused to avoid duplicates. | warn (amber) | Open backup |
| Upload | outcome `error` | "Upload failed" | warn (amber) | Open backup |
| Upload | outcome `offline` | "Offline — local version saved; Cloud upload will retry" | muted (gray) | |
| Upload | automatic upload is on, and an older engine says nothing about the upload | "Saved locally only" | muted (gray) | |

With the schedule off, without a last run, and after a run without a problem there is no line. No line does not
mean that all is well, and no line says so.

### A line about Endstate itself

Below the lines of the daily check, in the same look: grey, or amber when something is wrong, with at most one button.
The words are in `src/lib/own-update.ts`. A person who pressed "Check for updates" in the settings also gets the first of them
in a toast. After the press the line stands at the foot of every other screen too, below the page, so that it covers
nothing. The version in the settings then says "There is a newer one".

| Line | When | Color | Button |
|------|------|-------|--------|
| "Endstate cannot use its engine. The settings say why" | The engine did not answer at the start, or not as this version needs it. No door can be used. It is the first line | warn (amber) | Try again |
| "A new version of Endstate is ready" | The check at the start found one. The tooltip names it: "Version 3.24.0" | muted (gray) | "Restart to update", or "Download" where the person installs it |
| "Downloading the new version of Endstate: 19.0 of 60.0 MB" | After the press. Without "of 60.0" when the size is not known | muted (gray) | |
| "The new version of Endstate is here. It waits until the work of Endstate is done" | A save, a setup, an undo, an update of apps or a change to the online backup runs. Endstate never restarts during it | muted (gray) | |
| "The new version of Endstate is here" | Such work began or ran since the press, and it is over. The line stays until the person presses, because a restart would take the result away | muted (gray) | Restart to update |
| "Installing the new version of Endstate" | The download is there, and no work ran or began since the press. Endstate starts again after it | muted (gray) | |
| "The new version of Endstate is installed. Close Endstate and open it again" | Endstate could not start itself again | muted (gray) | |
| "The new version of Endstate could not be downloaded" | The download or its signature failed | warn (amber) | Try again |
| "The new version of Endstate could not be installed. Download it instead" | The download was good, and the install failed | warn (amber) | Download |

### The doors

| Door | Text |
|------|------|
| Save this computer | "On your old PC: scan your apps and settings, then save everything as a portable file" |
| Set up this computer | "On your new PC: import the saved setup or choose an existing profile to install your apps" |
| Manage this computer | "Update your apps, and keep your save up to date" |

### Number on the door

The door "Manage this computer" shows how many updates the last check found. There is no number before the
first check, and none when the check found no update. A check that found nothing while a source failed does
not replace the earlier number, because it does not know. A screen reader gets the time of the check with the number,
and Manage shows it to everybody.

### Work behind a door

A few words on the edge of a door say what waits behind it. They stand in the place of the number, in the colour of the
door, dark enough for white words in light and in dark. They hide no line below the doors, and no line hides them.

| Door | Words | When |
|------|-------|------|
| Save | "Ready to look at" | A look at this computer ended while the person was on the start screen |
| Set up | "Results ready" | A setup ran, and nothing of it waits for a choice |
| Manage | "Restart to finish 1 update" | An update waits for a restart, as the last look of this session found. Nothing before the first look |
| Manage | "A restart may still be needed" | The engine cannot tell whether the restart is over |
| Manage | "Updating 2 apps" | Apps are updated now. Nobody should restart the computer then, so it goes before a restart |

A setup that still waits for a choice has a bar of its own below the doors: "Carry on with work-laptop", and below it what
is done, what did not end well and what waits, such as "30 installed, 2 didn’t install, 32 ready to install". A press goes
back to it as it was. The bar has the green of Set up.

---

## The Settings and the Account

### The settings

Three boxes, and one row for each thing. A row has its name, below it what is so now, and one switch or one button.

| Box | Rows |
|-----|------|
| "Daily check" | "Keep it up to date", "Check once a day" with its time, and "Then copy what changed to Endstate Cloud" |
| "Your saves" | "Where they are kept", then a row each for being signed in, for the copies, for what is there, for the plan and for the account. Who is not signed in has "Sign in" and "A purchase code" |
| "Endstate" | The version, "Something not working?", and "More" |

- A row is there only when the engine can do it. "Copy each save to Endstate Cloud" says "Not without an active plan"
  while the plan does not allow it.
- "The newest one" stands below the version only after a check that said so. Before one, it reads "Not checked yet".
- "More" has what few people need: the engine, the details, the past runs, the licences, and "Reset them".
- "Make a report" shows the whole report first. Endstate sends nothing. The person copies it.
- While the engine cannot be used, the line below the title says why, with "Try again". Below it, before the boxes, is Safe Mode.
- Another service than Endstate Cloud has its own name in every row, and no plan and no purchase code.

### The account

Signing in, making an account and choosing a new password are one form: a title, one line, the fields, the button, and
below it the other ways. "Sign in" can always be pressed, and says which field is missing. The other buttons wait until
the fields are right, and a line says what is not right yet. A person who is not signed in gets the form in the place of
the saves online.

The recovery key takes the whole window until it is kept in two ways. Nothing on that page leads away before (`key`).

When the file with the key gives none, the page says what the person still has, and leads on (`key-not-read`):

| The file | Title | Line after the account was made | Row | Buttons |
|----------|-------|---------------------------------|-----|---------|
| Cannot be opened now | "Endstate could not open your recovery key" | "Your account works, and your password opens your saves" | "In Endstate’s own folder on this computer. Keep this file until you have your key" | "Show the file", "Try again", "Go on for now" |
| Is damaged | "Your recovery key is lost" | "Your account works. Your password is now the only way to your saves" | "Damaged" | "Show the file", "Go on" |
| Is gone | "The file with your recovery key is not there any more" | "Your account works. If you moved the file, the key in it still works. If not, your password is the only way to your saves" | "Not there any more" | "Go on" |

While a file is there that holds a key, or that cannot be opened now, the start page says "Your recovery key is still in a
file on this computer", with "See it". A damaged file has no line, because no key can be read there. Endstate looks at the
files when the start page opens and when the window gets the focus, so a file that the person deleted has no line either.
"See it" leads to the
same pages. Their line is then "An account can need this key if its password is lost": a sign-up that failed can leave a
file too, so nothing says that the account works. For a file that is gone, "If you moved the file, the key in it still
works" comes before that line.

The page names the account and the day of the key when they are known: "For user@example.com, made on 9 March 2026". The
text file and the PDF that the person saves name them too. The text file also has the warning of the engine in its words: "Anyone
with this phrase can reset your passphrase and decrypt your data." A line that a person wrote beside the 24 words hides no key.

Endstate empties its folder of captures at each start, so it takes no copy there, of a key or of a save: "Endstate empties
this folder when it starts. Choose another folder for your copy".

A text about this file gives its name and says "in Endstate’s own folder on this computer", with "Show the file". A whole
path is on the screen only when the folder cannot be opened.

### A question

A question stands in the middle of the window, and only when going on could lose something. Its first button loses nothing
and has the focus. Escape does the same. Its text says what can be lost, not how it works.

| Question | Text | Buttons |
|----------|------|---------|
| "Endstate is still at work" | "If you close it now, an app or a setting can stay half done." | "Keep it open", "Close anyway" |
| "Delete your account?" | What is deleted, that it cannot be undone, and that the saves on this computer stay. The person types the email first | "Keep it", "Delete it" |
| "Forget this copy?" | "Endstate stops waiting to send it. Your save on this computer stays." | "Keep it", "Forget it" |

### A screen that broke

"This screen stopped working" stands in the place of the screen. The line below it is true at every moment:

| Line | When |
|------|------|
| "What Endstate had started may still go on. Keep the computer on." | A run goes on |
| "Endstate changes nothing on this computer now." | No run goes on. Before it, how the last run ended, or where the save is that was just written |
| "The rest of Endstate works." in front of it | Only this screen broke, and there is no other news |

"Back to the start" is missing when the whole window broke while a run goes on, because a second run could begin.
"Copy what happened" copies the fault for a report. Its words are not on the screen.

---

## Manage This Computer

The screen shows the answers of `scan` and `updates`. `src/lib/manage-known.ts` decides what is known, the words
are in `src/lib/manage-model.ts`, and the names that can still change are in `src/lib/manage-names.ts`. This screen speaks of apps that a person had when they
saved, so its words differ from those of a check of a setup.

### The one line below the title

The title says how it stands with all apps. Below it stands one line, with at most one small button. The first of these that is so has the line:

1. What the person just did: "Saved 2 changes" with "Undo", or why it did not work, in amber.
2. An update that was cut off, in amber, with "Hide".
3. What nobody could read or check, in amber, with "Try again": "Winget could not reach its server, so its apps are not checked". For more than one source: "Not checked for updates: Winget (could not reach its server), Flatpak". When no source answered: "No source for updates could be reached".
4. What changed since the save, with "Save them" or "See them".

A press on a number below the apps shows only these apps, and the line then says what they are: "These are different from your save of 4 May. The new ones are already in it", with "Keep them all". The title stays, except for "5 apps you update by hand".

While another run of Endstate has the package managers, the title is "Waiting for another run of Endstate". When nobody answered about updates, there are no numbers, and no app has a "?".

The first look has the title "Finding your apps" and the line "Nothing on this computer changes", and a look with the apps of an earlier one has "Looking at this computer" and "You see your apps from 15:04". Below the apps stands the card of a look in Save, with the same words and the same time. `scan` has no stages, so its only steps here are "Looking for your apps" and "Waiting". On Windows the engine names all programs of the uninstall list at once. They have no number and no mark before the answer. The numbers of an earlier look are not there while a new one runs.

"History" stands at the top when the engine keeps saves, also during an update, which goes on. The way back leads to what the person had: the picked apps, the view, the update or its results.

"Checked at 10:05" and "Check again" stand below the apps beside "Daily check", and so does the button for the updates. A list shows them only while it has an app to update. "Daily check" opens a panel with the switch "Keep it up to date", or "Check once a day" with an older engine.

### Changes since the save

| `change` | In the list | On the card |
|----------|-------------|-------------|
| `gone` | "Gone" | "Gone. Version 3.1 is in your save of 4 May." |
| `new` | "New" | "New since your save of 4 May." |
| `moved`, `newer` | "Newer version" | "Newer than on 4 May", with both versions |
| `moved`, `older` | "Older version" | "Older than on 4 May", with both versions |
| `moved`, no direction | "Other version" | "Another version than on 4 May", with both versions |
| `same` | *(no word)* | "The same as in your save of 4 May." |
| `left_out` | "Not in your save" | "Not in your save. You left it out." |
| `not_checked` | "Not checked" | "Not checked against your save", with the reason |

**MUST rules:**

- An app that the save has and the computer lacks is "Gone". "Missing" belongs to a check of a setup, where a person expects the app.
- "Nothing changed since 4 May" needs everything that "Everything is up to date" needs, below. Otherwise it reads "No changes found since 4 May".
- A save without the mark of its computer is "from an older Endstate", and never "from another computer".
- A save that cannot be read is never "no save". The line says "Your save can’t be read, so changes are not shown", with the reason of the engine.

### Updates

| Answer of the engine | In the list | On the card |
|----------------------|-------------|-------------|
| A row in `updates` | "New version", or "Also changed" when the app changed too | "Version 2.6.0 is out" |
| A row with `held` | "Stays on 1.4.0" | "Stays on 1.4.0. Version 1.5.0 is out." |
| `group: "manual"`, or `source: "by_hand"` | "From its maker" | "It comes straight from its maker, so Endstate can’t update it for you" |
| No row, and the source answered | *(no word)* | "No update found" |
| The app is in `restartDue` | "Needs a restart" | "Version 2.6.0 waits for a restart of the computer", or "An update waits for a restart of the computer" without a row |
| The app is in `restartDue` with `start_time_unknown` | "May need a restart", after the other words | The other words, and "A restart may still be needed" |
| `notChecked`, or a source without an answer | "Not checked for updates" | "Not checked for updates", with the reason |
| `with_endstate` | *(no word)* | "Updates come with Endstate" |
| `neededByEndstate`, and its source answered | *(no word)* | "Endstate works with this app and does not update it here" |

When an app has a word already and something about it was not checked, the list adds "not all checked". The number below the icons, the filter, the group and the title say what was not checked, all with the same words: an app can be as the person saved it while nobody could look for its updates.

**MUST rules:**

- "Not checked" is an answer of its own. It never counts as "no update" or "nothing changed", and the screen names each source that failed.
- "Everything is up to date" needs an answer for each app: every source of `scan` was read, no source of `updates` failed, no app is "not checked", no other package of the system stays unchecked, and both looks are newer than the last save, set up or update. An app that is updated by hand or comes with Endstate also forbids it. Otherwise the heading is "No updates found".
- An app without a row is never "up to date".
- Endstate itself is never in the updates.

### Updating apps

The words are in `src/lib/update-words.ts`. They follow the status of each app in the answer of `install-updates`.

**Picking.** A person can pick any app, except one that Endstate has only seen and one that is gone. The title says "5 apps picked", the line below it "4 of them can be updated", and the button "Update 4".

**Before the run.** Endstate asks "Update 12 apps?" when Windows will ask more than once, when an app stays as it is, or when the engine says something about an app. With nothing to answer, the press that chose the apps starts the update. The question shows only the apps of this update, with "8 usually ask" and "4 usually don't" below them. The buttons are "Update 12 apps" and "Only the other 4". An app that stays, or that the engine has a word about, has a row. The row of an open app says "It is open. Close it, or it stays as it is", with "Look again".

**During the run.** The title is "Updating 12 apps", with "3 done, 9 left. You can keep using your computer" below it. A card has the app at work and what goes on with it, and below the card stands "Stop after this app", or "Stop" while no app is updated.

**After the run.** The title is "9 apps were updated". A person can undo the save or a setup while the results are open, so they never say how the save or an app is now. It says how many did not update only when no app was updated. Below the icons stand the numbers, and then "Left for you": one row for each app that needs the person, with "Try again" or "Ask again". Two rows are in sight, and "Show 3 more for you" has the others. The list shows every app with what became of it, as in the table below. After "Done", the line on the overview says "3 apps did not get your yes" with "Ask again", until the next update.

| Status | Before the run | In the list of the results |
|--------|----------------|----------------|
| `to_update` | Counted in the title. A row when the engine says something about the app | |
| `skipped` with `cancelled_by_user` | | "Did not get your yes", with "It did not get your yes in Windows" and the button "Ask again" |
| `installer_closed` | | "Not updated", with "Its installer was closed or stopped. The app was still on version 3.1." and the button "Try again" |
| `closed_or_not_allowed` | | "Not updated", with "Its installer was closed, or permission was not given. The app was still on version 3.1." and the button "Try again" |
| `skipped`, `failed` | A row with the reason | "Not updated", with the reason and the button "Try again" |
| Any row with `newVersionPresent` | | "Not known", with "Version 3.2 was there", and for a `failed` row "Its update reported an error, and version 3.2 was there. Check that the app works.". It can be another version than the offered one. When only an event told it: "a new version was there" |
| Any row with `checkApp` | | The sentence of its reason, and "Check that Example Paint opens". The update had begun to change the app, so a late no stands under "Not updated" and not under "Did not get your yes". A row that says "Check that the app works" already has no second sentence |
| `not_started` | | "Not started", with the button "Update them now" |
| `updated`, and the update needed a restart | | "Needed a restart", with "Updated to 3.2. The restart of the computer was still to come." |
| `updated`, and the new version was there | | "Updated", with "Updated to 3.2" |
| `present` | "1 app is up to date already" in the line below the title, or "Up to date already" as the title when all are | "Up to date already" |
| No answer about the app, or a status that the app does not know | | "Not known", with "It was not clear whether it was updated" |
| An app of `alsoChanged` | | "Also saved", with "3.1 to 3.2". With more than three apps, the group opens with a press. An app that has a row already is not in the group: its row adds "Version 3.3 was saved" when the save has another version than the row |

In the list, the title of a group has its button. For "Not updated" the button counts: "Try both again", "Try all 3 again",
or "Try 2 apps again" when it cannot repeat all of them. With several such apps, each of them also has "Try again" beside
its reason.

The results are a record of the run, in the past tense. Nothing that happens later changes them. Only the overview says how the computer is now.

Before the run, the reason is the sentence of the engine, except for `app_open`: "It is open. Close it, or it stays as it is". In the results it has words of its own for each `reason` of the contract, in `update-words.ts`, because the sentence of the engine is about a moment that can be over: "Example Notes is open" becomes "It was open. Close it and try again". For a `reason` that the app does not know, the results show the sentence of the engine too. Without one, both say "Endstate gave no reason".

| Situation | Words |
|-----------|-------|
| The engine found an update that nobody can start (`updates[].reason`) | "1 app cannot be updated now". Below the apps stands the number "1 cannot be updated now". A press shows only these apps, with "Click an app to see why" below the title. The card says "Endstate couldn't read the new version", or "Endstate cannot install its new version now" for a reason that the app does not know |
| An update waits for a restart (`restartDue`) | "Restart the computer to finish 1 update", and "Needs a restart" at the app. The group of these apps adds "Choose Restart, not Shut down" on Windows. The app has no button, and "Update 2 apps" does not count it |
| The engine cannot tell whether the restart is over | "A restart may still be needed", and "May need a restart" at the app, which can still be updated |
| An update was cut off (`interrupted`) | "The update of Example Paint was interrupted. Check that the app works", in amber below the title, with the button "Hide" |
| Another run of Endstate updates apps, and this one waits | "Waiting for the update of “Example Paint”, running since 13:57". When the engine names no app: "Waiting for another run of Endstate to finish" |
| The engine works on an app | "Updating" below the name of the app, with "Windows may ask for your yes" when a window can open |
| One app has its result, and the next one did not begin | "Getting the next app ready" |
| The engine used a word that the app does not know for the end of an app | "The update goes on", and "No result yet" at the app |
| All apps have a result, and the answer is not there yet | "Finishing" |
| The person pressed "Stop after this app" or "Stop" | "Stops after this app", or "Stops before the next app" while no app is updated |
| The stop did not reach the engine | "Endstate could not stop the update yet. It tries again." |
| The save had the new versions in the list below | "The new versions were saved". With an update that needed a restart: "The other new versions were saved" |
| The save had none of them | "The new versions were not saved", with the button "Save this computer" |
| The save lacked some of them | "Some new versions were not saved", with the same button |
| Nobody told what the save had, or an app has no clear result | "It was not clear whether all new versions were saved", with the same button |
| The save lacked one of them, and the line says "Some new versions" | "This version was not saved" at the app |
| The save of the run failed (`save.reason`) | The sentence goes on: "The new version was not saved, because Endstate could not finish its copy of the save". Without a reason that the app knows, it ends before the comma |
| The engine saved, and left the app out (`inSave` `false`) | "The new version was not saved", without the button: the person left the app out, or it is new since the save and waits for an answer |
| There is no save (`save.status` `no_save`) | "Save this computer, and a new one can get the same apps" |
| The run gave no answer | "The update ended without a clear result" |

**MUST rules:**

- Only the engine says which restarts are due, and Endstate shows them also after it was closed. An app that waits for a restart is never offered, and nothing says "Everything is up to date", "Nothing to update" or "No updates found" beside it.
- "Try again" and "Check again" leave out an app that waits for a restart, because the restart closes Endstate too.
- The words about the save are about the new versions in the list below them. Without a new version, they are absent.
- A number is a number of apps. An app that is there twice counts once.
- An app that is gone shows no version, because the one from before is not there any more.
- Each sentence about a save, a restart or a number stands in the table "When each sentence is true" below. A new sentence gets a row there first.
- Each sentence about an app follows from one word of the engine: its `status`, its `reason` or `newVersionPresent`. The screen shows the versions as they are. It never compares them to find out what happened, because one version can have two texts. A word that the app does not know gets a careful sentence and no claim.
- "Did not get your yes" and "Ask again" are only for `cancelled_by_user`: a window of the system asked, and there was a no, no answer in time, or somebody closed that window. An installer that was closed or stopped is `installer_closed`, with a yes before it or without a question. It is never a missing yes. When Winget does not say which of the two happened, the reason is `closed_or_not_allowed`, and the words name both.
- An app is "updated" only when its new version is there and works. An app that needs a restart counts on its own. While the run goes on, an app whose update ended is "Done", also when it needs a restart. The results say it.
- During the run, each line holds until the app ends. The engine sends no event for a yes, so the words are "may ask", and never "needs your yes" or "waits for you".
- The number of questions comes from the engine: "Windows usually asks for your yes 2 times". The words say "usually" each time, because a window can stay away and an installer can start others that ask again. They name Windows on Windows only, and say "Your computer" elsewhere.
- On a Mac, Homebrew asks, and for the password of the Mac. A row says so before the update: "The password you log in to this Mac with", "Endstate does not see it. No answer in ten minutes counts as a no".
- An app of Homebrew that Endstate cannot update (`update_by_hand`) says "Update it in the app itself, or with Homebrew", and has no "Try again", because a second try ends the same way.
- A "no" of the person stays a "no", also when the answer of the engine gets lost. After a "no" or a stop, nothing starts or repeats without a press.
- An installer that does not end: "“Example Paint” is still being updated, since 13:00. A large app can take long. If Windows asks for your yes or its installer shows a window, answer it there." The last sentence stands only for a package manager of Windows. The overview, a save and the record of a run have this one sentence. During the run, the card has the name already: "Still updating, since 13:00. If its installer shows a window, answer it there". In the record of a run it begins with "“Example Paint” was still being updated".

### The save that Endstate keeps

The words are in `src/lib/save-words.ts`, and the line about the changes is in `src/lib/manage-model.ts`. "Your save" is the newest save that the engine keeps of this computer.

| Situation | Words |
|-----------|-------|
| The save lacks the changes | "2 changes since 4 May are not in your save yet", with the button "Save them" |
| The engine does not say whether the save has a change | "2 changes since 4 May", with the button "Save them". The card says nothing about the save |
| The save has the changes, and the person has not answered them | "2 changes since 4 May, already in your save". The group has the button "Keep them all" |
| After "Save them" | "Saved 2 changes", or "Kept 2 changes" when the save had them already, with the button "Undo" |
| The newest save is newer than the file that the person made | "Only this computer has what changed since your file from 4 May.", with the button "Save this computer". It stands in the panel of the daily check and below the history. Nobody sees it without a file, or when the file is as new as the save |
| As above, and the history no longer has the file | "Only this computer has what changed since your last file.", with the same button |
| The switch "Keep it up to date" | In the panel and in the settings: "Once a day, in the copy on this computer. Settings only when you save". On Windows the panel adds "New apps are added when you open this screen". Without "Once a day" when the daily run is weekly, or cannot be there |
| After "Undo" | The line has the changes again, with "Save them". The history says "Undone. Your save is as it was before." |
| The engine cannot save | "Your changes were not saved", with its reason |
| The engine cannot note a file of the person | On the page of the saved file: "Your file is saved, but Endstate could not note it for “Manage this computer”.", with what the person can do. The words of the system stand behind "Details" |
| The engine refuses the file, for example because a restore would refuse it | "This save can't be used for “Manage this computer”. The saves there stay as they are.", with its reason |
| The file is older than the newest save | "Your file is saved. “Manage this computer” goes on with a later save." |

| `kind` in the history | Title |
|-----------------------|-------|
| `by_hand` | "Saved this computer" |
| `automatic` | "Saved 2 changes", with "by itself" beside the time |
| `update` | "Updated 2 apps" |
| `answer` | "Saved 2 changes", or "Kept 2 changes" |

| `change` | In the history | Before going back |
|----------|----------------|-------------------|
| `new` | "Added to your save" | "Come back into your save" |
| `gone` | "Taken out of your save" | "Leave your save" |
| `moved` | "3.1 to 3.2" | "Become another version" |
| `moved` without versions | "From another source" | "Come from another source" |
| `left_out` | "Left out of your save" | "Leave your save, as you left them out then" |
| `held` | "Stays on its version" | "Stay on their version" |
| `not_held` | "Does not stay on its version any more" | "Do not stay on their version any more" |

**MUST rules:**

- "Undo" and "Go back to this save" change the save, and nothing on the computer. The history says so beside the button, and the question before going back says it too.
- "Daily check" and "once a day" need a daily run that the system has. Without it, the panel says that Endstate saves only when this screen opens.
- The panel says why there is no daily run, in words for each reason: "The daily run belongs to another account of this computer", "Windows cannot say now whose the daily run is, so Endstate leaves it as it is", "Something else has the name of the daily run, and Endstate leaves it as it is", "The folder of the daily run is not here, for example because its drive is away". Then it says that Endstate saves only when this screen opens, and what helps. When the system did not answer, it says neither that there is a daily run nor that there is none.
- A list that cannot be read is never "Nothing has changed yet". See "The history".
- A file that is written is "saved", whatever the engine says after it.

### The history

The history has the saves that the engine keeps and the setups that Endstate ran, in one list with the newest first. The
words about a save are above, and those about a setup are in `src/lib/setup-history-words.ts`. A square says what an
entry is: green for a setup, blue for a save, the colour of Manage for updates. What was undone has a
struck title in grey and "Undone" after the time. Only what went back is struck: when the apps of a setup stay, its title is
plain, and its list strikes "with its settings". These words are not struck for an app with a setting that the undo left
as it is. Another try that changed nothing says "nothing new". The history does not open on it, but on the newest entry
before it that changed something, which has the undo.

| Situation | Words |
|-----------|-------|
| A setup | "Set up from desktop", with the time and "71 apps" below it. A name that is not one word has quotation marks |
| What it did, one line for each app | "Installed from Flatpak, with its settings", "Installed from Nix", or "Settings put in place" for an app that was here |
| It can go back | "Undo this setup". On Windows "Undo the settings", with "The apps stay, and you can remove them in the Windows settings" |
| A later setup can go back too | "The setups after this one go back first", and no button to undo. When the setup did not finish too, the way back to its save and its line stay, and this stands before that line |
| Only its settings or only its apps went back | "Settings undone" or "Apps undone" |
| The page of the undo said "Partly undone" or "Nothing was undone" | "Partly undone" or "Nothing was undone", with a plain title |
| An error, or the end of the computer, stopped a setup after it did something (`history-cut-off`) | It is in the list with "not finished" and with what it did. "Open this save again", or "Choose the save" when the file is not there. The line: "Open the save again to bring the rest. What is here is left alone. Some settings may have come back already". The last sentence is there only when the setup was to bring settings. Where this page has no undo for it, the line then ends with "“Undo changes”, on the page with your saves, shows what can go back". On Windows, a setup without settings begins with "There is no undo for this" |
| Endstate changes the computer now | "You can undo this when Endstate is done with your apps" |
| An older Endstate ran it, or the engine gave it no name | "“Undo changes”, on the page with your saves, shows what can go back", where there is no button |
| Nothing is in it | "Nothing has changed yet" and "What Endstate saves and sets up shows here", with "Set up this computer" and "Save this computer" |
| Neither the saves nor the setups can be shown, and one of them could not be read | "The history can’t be read" and "Your apps and your saves are as they were", with the reason of the engine and "Try again" |
| One of the two could not be read | The other one, and below it "Your saves can’t be read" or "The setups can’t be read", with the reason and "Try again" |

**MUST rules:**

- What the history says about a setup comes from the file that Endstate wrote after its run. It never says how the computer is now, and it gives no time for a single app.
- The history does not say that each change can be undone, or that nothing in it is deleted. Neither is true.
- On Windows, "Undo the settings" is there only when the setup brought settings.

### When each sentence is true

The table has the sentences about a save, a restart or a number that "Manage this computer" and its door say about
the computers of its test: Windows, with apps from Winget and apps that a person updates by hand, with "Keep
it up to date" on or off, and while other programs update apps too. `{n}` and `{m}` are numbers, `{version}` is a version,
`{day}` is a time and `{text}` is a sentence of the engine. `{app|apps}` is the first word for one, and the second
word for more.

It does not have the sentences for:

- other sources than Winget, a source that is not read, and other systems than Windows
- a save that cannot be read, and an engine that lost the mark of this computer
- an Endstate whose engine cannot look for updates: the title is "108 apps on this computer"
- an installer that does not end
- "Save them" and "Undo", the history, the panel of the daily check, and the notices on the start screen

The rows for the results are about the end of the run. All others are about the computer as the last look saw it.

`src/test/true-sentences.ts` has the same table with a check for each row. A test walks through both screens and holds
each sentence to it. Change both together.

<!-- true-sentences -->

| Sentence | Where | True when |
|----------|-------|-----------|
| {n} {app\|apps} can be updated | Start screen | The last look for updates found so many updates that a person can start, no update began since, and none waits for a restart |
| {n} {app\|apps} can be updated | Title and the line below it | So many apps have an update that a person can start. An app that waits for a restart is not one of them |
| {n} can be updated | Numbers below the icons | As in the title |
| Can be updated, {n} | Title of a group of apps | The apps below it have such an update, and no other app has one |
| can be updated | Below an app, and for a screen reader | The app has such an update |
| new version | Below an app, and for a screen reader | The app has such an update |
| also changed | Below an app, and for a screen reader | The app has such an update, and it changed since the save |
| Version {version} is out | Card of an app | The source of the app has this version, and it is another one than on the computer |
| From {version} to {other} | Card of an app | The app has the first version, and its source has the second one |
| A new version is out | Card of an app | The source of the app has a new version, and Endstate could not read which one |
| A new version is out | Title and the line below it | The person looks at the apps that can be updated |
| Save this computer | Buttons | There is no save of this computer. This is the button beside the one for the updates |
| Update {n} {app\|apps} | Buttons | A press updates so many apps |
| {n} {app\|apps} cannot be updated now | Title and the line below it | So many apps have an update that nobody can start, and none can be updated or waits for a restart |
| {n} cannot be updated now | Numbers below the icons | So many apps have an update that nobody can start. A press shows them, and the card of each says why |
| Cannot be updated now, {n} | Title of a group of apps | The apps below it have such an update, and no other app has one |
| Everything is up to date | Title and the line below it | Every app was looked at, and none has a new version |
| Nothing to update | Title and the line below it | Every app was looked at, and only apps that stay on their version have a new one |
| No updates found | Title and the line below it | No app has a known update. An app without an answer can have one |
| {n} {app\|apps} did not get your yes | Title and the line below it | In the last update, a window asked about so many apps and got no yes, and each still has its update. A failed save comes first |
| No apps found | Title and the line below it | The engine found no app, and the save has none |
| Your {n} {app\|apps} | Title and the line below it | The person looks at the list of all apps, and so many are on this computer |
| Click an app to manage it | Title and the line below it | Below that title, and for a group of apps |
| Click any app to manage it | Title and the line below it | There is no save to compare with |
| Click an app to manage it, or tick several | Title and the line below it | As before, and more than one app can be updated |
| {n} {app\|apps} on this computer | Title and the line below it | So many apps are on this computer. As a title, it says that nobody could look for updates |
| {n} on this computer | Numbers below the icons | So many apps are on this computer, and there is no save to compare them with |
| {text}, so its apps are not checked | Title and the line below it | The package manager of some apps did not answer about updates. The text says which one and why |
| {n} {app\|apps} found | Title and the line below it | The search found so many apps |
| {n} {app\|apps} found: {text} | Title and the line below it | The search found up to three apps, and these are their names |
| Restart to finish {n} {update\|updates} | Start screen | As the last look found it. While apps are updated, nobody should restart the computer, so it says nothing until the next look |
| Restart the computer to finish {n} {update\|updates} | Title and the line below it | So many apps have an update that needs a restart |
| A restart may still be needed | Start screen | As the last look found it |
| A restart may still be needed | Title and the line below it | An update needs a restart, and nobody can tell whether the computer started since |
| A restart may still be needed | Card of an app | The update of this app needs a restart, and nobody can tell whether the computer started since |
| Choose Restart, not Shut down | Title and the line below it | An update needs a restart, on Windows |
| {n} {needs\|need} a restart | Numbers below the icons | As in the title |
| {n} may need a restart | Numbers below the icons | So many apps have an update after which nobody can tell whether the computer started |
| Need a restart, {n} | Title of a group of apps | The apps below it wait for a restart, and no other app does |
| May need a restart, {n} | Title of a group of apps | The person looks at the apps that may need one |
| needs a restart | Below an app, and for a screen reader | An update of the app needs a restart |
| may need a restart | Below an app, and for a screen reader | Nobody can tell whether the computer started since the update of the app |
| Version {version} waits for a restart of the computer | Card of an app | The app waits for a restart, and its source has this version. It can be the one that waits or a newer one |
| An update waits for a restart of the computer | Card of an app | The app waits for a restart, and its source has no other version that Endstate could update it to |
| The update of {text} was interrupted | Title and the line below it | Endstate or the computer stopped while this app was updated. No update began since, and the person did not hide it |
| Check that the app works | Title and the line below it | As before |
| {n} {change\|changes} since {day} | Title and the line below it | So many apps are new, gone or have another version than in the save, and the line does not say that a save has a part of it |
| {n} {change\|changes} since {day} {is\|are} not in your save yet | Title and the line below it | So many apps changed, and the newest save has none of it |
| {n} {change\|changes} since {day}, {m} not in your save yet | Title and the line below it | So many apps changed, and the newest save misses the change of so many |
| {n} {change\|changes} since {day}, already in your save | Title and the line below it | So many apps changed, and the newest save has all of it |
| {n} {change\|changes} since {day}, {m} already in your save | Title and the line below it | So many apps changed, and the newest save has the change of so many. The others are gone, or stay on their version |
| {This is\|These are} different from your save of {day} | Title and the line below it | The person looks at the apps that changed |
| {The new one is\|The new ones are} already in it | Title and the line below it | After that, when the newest save has every change of these apps |
| {It is\|They are} not in it yet | Title and the line below it | After that, when the newest save misses a change of each of these apps |
| {n} of them {is\|are} already in it | Title and the line below it | After that, when the newest save has the change of so many of them |
| {n} of them {is\|are} not in it yet | Title and the line below it | After that, when the newest save misses the change of so many of them |
| Nothing changed since {day} | Title and the line below it | Every app was looked at, and all are as in the save |
| No changes found since {day} | Title and the line below it | No app is known to be different from the save |
| Your apps were not checked against your save | Title and the line below it | There is a save, and no app could be compared with it |
| {n} changed | Numbers below the icons | So many apps are new, gone or have another version than in the save |
| On this computer, {n} | Title of a group of apps | The person looks at the apps on this computer |
| Changed, {n} | Title of a group of apps | The apps below it changed, and no other app did |
| Other changes, {n} | Title of a group of apps | The apps below it changed. Others did too, and stand in another group |
| {n} as you saved {it\|them} | Numbers below the icons | So many apps are as in the save |
| {n} {app\|apps} as you saved {it\|them} | Title and the line below it | So many apps are as in the save |
| As you saved them, {n} | Title of a group of apps | The apps below it are as in the save |
| The same as in your save of {day} | Card of an app | The save has the version of the app |
| New since your save of {day} | Card of an app | The save does not have the app |
| Version {version} is in your save of {day} | Card of an app | The app is gone, and the save has this version |
| Newer than on {day}: it was {version} in your save and is {other} now | Card of an app | The save has the first version, and the computer has the second one, which is newer |
| Older than on {day}: it was {version} in your save and is {other} now | Card of an app | The save has the first version, and the computer has the second one, which is older |
| new | Below an app, and for a screen reader | The save does not have the app |
| newer version | Below an app, and for a screen reader | The save has an older version of the app |
| older version | Below an app, and for a screen reader | The save has a newer version of the app |
| gone | Below an app, and for a screen reader. Card of an app | The save has the app, and the engine does not find it on the computer |
| Not in your save | Card of an app | The person left the app out of the save |
| not in your save | Below an app, and for a screen reader | The person left the app out of the save |
| Has it already | Card of an app | The app is new, and the newest save has this version |
| Has this version already | Card of an app | The app has another version than before, and the newest save has it |
| Does not have this change yet | Card of an app | The newest save misses the change |
| Does not have this change, because you took it back | Card of an app | The person took the change back, so no look saves it |
| Does not have it yet | Card of an app | The app is new, and the engine cannot tell whether the person left it out |
| It can be an app that you left out | Card of an app | The app is new, and the engine cannot tell whether the person left it out |
| Save this computer again to decide | Card of an app | After this, because neither the daily save nor “Save them” takes such an app |
| Keeps it on {version} | Card of an app | The person keeps the app on this version, which the save has |
| Your changes were not saved: {text} | Title and the line below it | "Keep it up to date" is on, the engine could not finish the save, and no update was cut off. It says why, what to do and the cause. It comes before the apps that got no yes |
| Endstate could not check {n} {new entry\|new entries} in the list of installed apps | What nobody could read or save | The engine cannot tell what so many new entries are, and it saved none of them |
| Save this computer, and you also see what changes | Title and the line below it | There is no save of this computer |
| Your save is from an older Endstate | Title and the line below it | The save has too little to compare with |
| Save again to see changes | Title and the line below it | The save has too little to compare with |
| Your save is from another computer | Title and the line below it | The save is from another computer |
| Your save is from another computer, so changes are not shown | Title and the line below it | The save is from another computer, and all of its apps are here |
| Your save could not be compared with this computer | Title and the line below it | The engine compared no app and did not say why |
| {n} of its apps {is\|are} not here | Title and the line below it | So many apps of that save are not on this computer |
| Not checked against your save: the save is from another computer | Card of an app | The save is from another computer |
| Not checked against your save: the save is from an older Endstate | Card of an app | The save has too little to compare with |
| Not checked against your save | Card of an app | The engine did not find the app, and an update of it waits for a restart |
| Save this computer, and changes show up here | Title and the line below it | There is no save of this computer |
| Not checked against your save | Title and the line below it | There is a save, and no app could be compared with it |
| {n} {app\|apps} | Title and the line below it | The list has so many apps from a package manager |
| not checked for updates | Below an app, and for a screen reader | The app has no answer about updates |
| not checked against your save | Below an app, and for a screen reader | The app has no answer about the save |
| not checked | Below an app, and for a screen reader | The app has neither answer |
| not all checked | Below an app, and for a screen reader | The app has no answer about updates or about the save, and something else is known |
| {n} not checked for updates | Numbers below the icons | So many apps have no answer about updates, and each app has one about the save, or there is no save |
| {n} {app\|apps} not checked for updates | Title and the line below it | So many apps have no answer about updates, and each app has one about the save, or there is no save |
| Not checked for updates, {n} | Title of a group of apps | The apps below it have no answer about updates, and each app has one about the save, or there is no save |
| {n} not checked against your save | Numbers below the icons | So many apps have no answer about the save, and each app has one about updates |
| {n} {app\|apps} not checked against your save | Title and the line below it | So many apps have no answer about the save, and each app has one about updates |
| Not checked against your save, {n} | Title of a group of apps | The apps below it have no answer about the save, and each app has one about updates |
| {n} not checked | Numbers below the icons | So many apps have neither answer, and all others have both |
| {n} {app\|apps} not checked | Title and the line below it | So many apps have neither answer, and all others have both |
| Not checked, {n} | Title of a group of apps | The apps below it have neither answer, and all others have both |
| {n} not fully checked | Numbers below the icons | So many apps lack an answer, and not all of them the same one |
| {n} {app\|apps} not fully checked | Title and the line below it | So many apps lack an answer, and not all of them the same one |
| Not fully checked, {n} | Title of a group of apps | The apps below it lack an answer, and not all of them the same one |
| {n} {stays\|stay} on {its\|their} version | Numbers below the icons | So many apps have a new version, and the person keeps the old one |
| {n} {app\|apps} {stays\|stay} on {its\|their} version | Title and the line below it | So many apps have a new version, and the person keeps the old one |
| Stay on their version, {n} | Title of a group of apps | The apps below it have a new version, and the person keeps the old one |
| stays on {version} | Below an app, and for a screen reader. Card of an app | The app has this version, and the person keeps it |
| stays on its version | Below an app, and for a screen reader | The person keeps the version of the app |
| {n} you update by hand | Numbers below the icons | No package manager has so many of the apps |
| {n} {app\|apps} you update by hand | Title and the line below it | No package manager has so many of the apps |
| It comes straight from its maker, so Endstate can’t update it for you | Card of an app | No package manager has the app |
| Its settings are saved like any other app’s | Card of an app | As before, and the last save of this computer has settings of the app |
| You update these by hand, {n} | Title of a group of apps | No package manager has the apps below it |
| No app that you update by hand | Title and the line below it | A package manager has every app |
| Endstate still saves {its\|their} settings | Title and the line below it | The person looks at the apps that Endstate does not update, and the last save of this computer has settings of each of them |
| Apps, {n} | Title of a group of apps | The apps below it are all apps that no other group has |
| Other apps, {n} | Title of a group of apps | The apps below it are not in the groups above it |
| In this update, {n} | Title of a group of apps | The apps below it are the ones that are updated now |
| {version} | Card of an app | The engine sees this version. An app that is gone has none |
| No update found | Card of an app | The source of the app has no other version |
| {n} {app\|apps} picked | While the person picks apps | The person picked so many apps |
| It can be updated | While the person picks apps | The person picked one app, and there is an update to start for it |
| All of them can be updated | While the person picks apps | The person picked several apps, and there is an update to start for each |
| {n} of them can be updated | While the person picks apps | There is an update to start for so many of the picked apps, and not for all |
| Update {n} | While the person picks apps | As before. A press updates so many apps |
| Update {n} {app\|apps}? | Preview of an update | The engine will update so many of the apps |
| Update {n} {app\|apps} | Preview of an update | The button that starts the update of so many apps |
| {n} {app is\|apps are} up to date already | Preview of an update | So many of them have the new version already |
| Nothing can be updated now | Preview of an update | The engine will update none of them |
| Up to date already | Preview of an update | All of them have the new version already |
| {n} usually {asks\|ask} | Numbers below the icons, for an update | A window can ask about so many of the apps |
| {n} usually {doesn’t\|don’t} | Numbers below the icons, for an update | No window asks about the others that will be updated |
| Only the other {n} | Preview of an update | As before. This button leaves the others as they are |
| Windows usually asks for your yes once | Preview of an update | The engine opens one window that asks |
| Windows may ask for your yes | Preview of an update | One installer can open a window that asks |
| Windows usually asks for your yes {n} times | Preview of an update | The engine expects so many windows that ask. One can stay away, and an installer can open more |
| Updating {n} {app\|apps} | Start screen. While apps are updated | The engine works on so many apps now |
| {n} done, {m} left | While apps are updated | So many of them have a result, and so many have none yet |
| {n} left | Numbers below the icons, for an update | So many of them have no result yet |
| {n} updated | Numbers below the icons, for an update | So many have their new version |
| {n} not updated | Numbers below the icons, for an update | So many stayed as they were |
| {n} needed a restart | Numbers below the icons, for an update | The updates of so many needed a restart |
| {n} up to date already | Numbers below the icons, for an update | So many had their new version before the update |
| {n} without a result yet | Numbers below the icons, for an update | The engine is done with so many, and only its answer can say what became of them |
| {n} not known | Numbers below the icons, for an update | After the update. Nobody knows what became of so many, or a new version was there and the engine did not call them updated |
| {n} not started | Numbers below the icons, for an update | The engine did not begin with so many |
| Nothing was updated | Results | The engine said no before it updated anything |
| {n} {app was\|apps were} updated | Results | The run brought a new version to so many of the apps below |
| {n} {app\|apps} did not update | Results | No app was updated, and the update of so many did not work, or did not start for a reason |
| Restart the computer to finish {n} {update\|updates} | Results | So many of the updates below needed a restart. Endstate itself closes with the restart |
| No app was updated | Results | The run brought no new version to the apps below, and none of them failed |
| Up to date already | Results | All of the apps below had the new version before the update |
| The update ended without a clear result | Results | Nobody knows what became of an app below, or a new version was there and the engine did not call it updated |
| The new {version was\|versions were} saved | Results | At the end of the run, the save had every new version in the list below |
| The other new {version was\|versions were} saved | Results | As before, and another update below waited for a restart |
| The new {version was\|versions were} not saved | Results | At the end of the run, the save had none of the new versions in the list below |
| The other new {version was\|versions were} not saved | Results | As before, and another update below waited for a restart |
| Some new versions were not saved | Results | At the end of the run, the save missed a new version in the list below. It had some, or nobody knows it of all others |
| because {text} | Results | After one of the sentences above. The engine said why its save failed, and it is the reason for each version that the save may have missed |
| It was not clear whether all new versions were saved | Results | Endstate was not told of a new version in the list below whether the save had it |
| Save this computer, and a new one can get the same apps | Results | The run brought a new version, and there was no save of this computer |
| Save this computer | Results | There was no save, the save of the run failed, or nobody told Endstate what it has. This is the button. Not when the engine saved and left the app out |
| Update the other {n} apps | Results | The person stopped the update, and the engine did not begin with so many apps. This is the button |
| Updated, {n} | Title of a group of results | The run brought a new version to the apps below it |
| Needed a restart, {n} | Title of a group of results | The updates of the apps below it needed a restart |
| Not updated, {n} | Title of a group of results | The update of the apps below it did not work, or did not start for a reason |
| Did not get your yes, {n} | Title of a group of results | A window asked about the apps below it and got no yes |
| Not known, {n} | Title of a group of results | Nobody knows what became of the apps below it, or a new version was there and the engine did not call them updated |
| Not started, {n} | Title of a group of results | The engine did not begin with the apps below it |
| Up to date already, {n} | Title of a group of results | The apps below it had the new version before the update |
| Also saved, {n} | Title of a group of results | The save took in a new version of the apps below it with the run. The person did not choose them, and no other group has them |
| Updated to {version} | What became of one app | The run brought this version |
| Updated | What became of one app | The engine said that it updated the app, and gave no answer that names the version |
| The restart of the computer was still to come | What became of one app | The update of the app needed a restart |
| This version was not saved | What became of one app | At the end of the run, the save missed the new version of the app, and it had others of the list or nobody knows it |
| Version {version} was saved | What became of one app | The save of a repeat took in this version of the app, after the first run could not save one. Not when the row names this version already |
| It did not get your yes in Windows | What became of one app | A window asked about the app and got no yes |
| The computer had to restart first | What became of one app | The app waited for a restart from before, so the engine did not start its update |
| Choose Restart, not Shut down | What became of one app | As before, on Windows |
| Its installer was closed or stopped | What became of one app | The installer was closed or stopped, and no new version was there |
| Its installer was closed, or permission was not given | What became of one app | One of the two happened, and the engine cannot tell which one |
| The app was still on version {version} | What became of one app | After each of these two. The engine saw this version after it |
| Its update reported an error, and version {version} was there | What became of one app | The update failed, says the engine, and this new version was there all the same. Another program can have brought it |
| Its update reported an error, and a new version was there | What became of one app | As before, and the engine gave no answer that names the version |
| Version {version} was there | What became of one app | The engine did not call the app updated for another reason, and this new version was there all the same |
| A new version was there | What became of one app | As before, and the engine gave no answer that names the version |
| Check that the app works | What became of one app | After each of the two sentences about an error |
| It was not clear whether it was updated | What became of one app | Nobody told Endstate what became of the app |
<!-- /true-sentences -->

---

## Implementation Reference

**GUI code:** `src/lib/apply-utils.ts`
- `UI_STATUS_MAP` - Base status config
- `PHASE_STATUS_MAP` - Phase-specific overrides
- `getPhaseAwareStatusForEvent()` - Canonical resolution function
- `engineStatusToStatusKey()` - Engine → GUI mapping

**Undo results:** `src/lib/undo-result.ts`
- `undoResult()` - Engine answers → title and facts

**Manage this computer:** `src/lib/manage-known.ts`, `src/lib/manage-model.ts`, `src/lib/update-words.ts`
- `whatIsKnown()` - Engine answers → rows, counts and what is complete
- `headingFor()`, `rowNote()`, `changeSentence()`, `updateSentence()` - Engine answers → words
- `stepLine()`, `entryTitle()`, `changeNote()`, `goingBack()` - Saves of the engine → words, in `src/lib/save-words.ts`

**Engine code:** `engine/events.ps1`, `engine/apply.ps1`, `engine/verify.ps1`
- `Write-ItemEvent` - Emits item events with status/reason
- `Install-AppViaWinget` - Detects user_denied (heuristic)

---

## Enforcement

### Tests

**GUI:** `src/lib/status-contract.test.ts` (unit tests for critical mappings), `src/lib/undo-result.test.ts` (undo titles and facts for every engine answer), `src/lib/manage-model.test.ts` (words for changes, updates and "not checked"), `src/lib/schedule-notices.test.ts` (lines of the start screen)
**Engine:** `tests/contract/EventsContract.Tests.ps1` (schema validation)

### Drift Prevention

Changes to status/phase semantics **MUST**:
1. Update this doc (single source of truth)
2. Update `event-contract.md` if JSONL schema changes
3. Update GUI implementation (`apply-utils.ts`)
4. Update engine implementation if event emission changes
5. Update tests to lock new behavior

See `.windsurf/rules/project-ruleset.md` in both repos.

---

## Legacy CLI Mapping (Deprecated)

| Engine / CLI concept | Preview label | Apply result label |
| --- | --- | --- |
| needs_install / planned_install | To install | Installed (if succeeds) / Failed (if fails) |
| already_present / no_op | Already present | Already present |
| skipped / excluded / policy_skip | Skipped | Skipped |
| evaluation_error | Failed (preview) | Failed |

**Note:** Use Table 2 above for authoritative mappings.
