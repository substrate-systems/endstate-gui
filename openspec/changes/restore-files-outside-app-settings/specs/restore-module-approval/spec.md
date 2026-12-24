## ADDED Requirements

### Requirement: Files outside app settings need their own tick

When the engine advertises `features.restoreFilter.manifestEntries`, the settings choice SHALL list each `restoreEntries` row without `module`, except type `config-set`. One checkbox SHALL stand for all of them and start unchecked. The GUI SHALL add the advertised word to `--restore-filter` only when the checkbox is ticked.

#### Scenario: An older setup holds a file that the catalogue does not confirm

- **GIVEN** the preview has a row with `claimedModule` and without `module`
- **WHEN** the person chooses "Install apps and restore settings"
- **THEN** the GUI lists the target of the row beside an unchecked checkbox

#### Scenario: A ticked app has files in the list

- **GIVEN** a listed row whose `claimedModule` is a ticked module
- **WHEN** the checkbox is not ticked
- **THEN** the GUI says that files that the setup lists under the app stay out

#### Scenario: The checkbox is ticked

- **WHEN** the person ticks the checkbox and applies
- **THEN** the engine command includes `--enable-restore` and a `--restore-filter` with the ticked modules and the advertised word
- **AND** this holds also when no module is ticked
- **AND** the check after the run does not get the advertised word

#### Scenario: The checkbox is not ticked

- **WHEN** the person applies without a tick
- **THEN** `--restore-filter` does not hold the advertised word
- **AND** the GUI shows the general warning `restore_entries_not_selected` in words that name the checkbox

#### Scenario: The person leaves out an app

- **GIVEN** the checkbox is ticked and the person leaves out an app of the setup
- **WHEN** the result has a listed row with `claimedModule` and `selected: false`
- **THEN** the GUI names the row as left out, and says to set up again with all apps
- **AND** it says nothing about rows with `selected: true`
- **AND** the preview says that the tick also covers files that the setup lists under this app

#### Scenario: The engine has no such word

- **GIVEN** an engine that does not advertise `features.restoreFilter`
- **WHEN** the preview is shown
- **THEN** the GUI shows no such checkbox and sends the same commands as before

### Requirement: Ticked settings that stay out are named

When a run leaves out an app, the result SHALL name, directly under its verdict, each ticked module of which settings stayed out, with the reason and what to do. The `selected` values of the `restoreEntries` rows decide. Without such rows `configResolutions` decide, and without these the apps that were sent. The GUI SHALL NOT need a warning or a reason from the engine.

#### Scenario: The app of ticked settings is left out

- **GIVEN** the person ticks the settings of an app and leaves out the app
- **WHEN** the result has rows of its module with `selected: false`
- **THEN** the GUI says under the verdict that the settings of this app were not restored because the person left it out
- **AND** it says to set up again with the app
- **AND** this holds also when the engine gives no reason, or when the run fails without a list

#### Scenario: The engine restores them all the same

- **GIVEN** the app that is left out is already installed
- **WHEN** the result has the rows of its module with `selected: true`
- **THEN** the GUI does not say that they stayed out

#### Scenario: The settings belong to no app in the list

- **GIVEN** the person ticks a module that no app of the preview owns, and leaves out an app
- **WHEN** the result has rows of the module with `selected: false`
- **THEN** the GUI names the module and says to set up again with all apps

#### Scenario: A preference is not in the result

- **GIVEN** a ticked preference whose app is not in the run
- **WHEN** the `settings` of the result do not hold it
- **THEN** the GUI names it as stayed out

#### Scenario: Before the run

- **WHEN** the person ticks settings and leaves out their app
- **THEN** the preview says that these settings can stay out

### Requirement: An undo says what it leaves

The GUI SHALL list each `revert` result with status `kept` or `pending`, with its `reason` and `remediation`, before and after an undo, and SHALL NOT count it as undone. The GUI SHALL show the `warnings` of a `revert`. The GUI SHALL report nothing to undo only when `revertedRestoreRunId` is null and `revertCount`, `keptCount` and `pendingCount` are all zero or absent.

#### Scenario: An undo keeps a file

- **GIVEN** the undo preview has one `dry-run` row and one `kept` row
- **WHEN** the GUI shows the preview
- **THEN** it counts one setting to restore
- **AND** it lists the kept file with the engine's reason

#### Scenario: An undo changes nothing

- **GIVEN** the undo preview has only `kept`, `pending` or skipped rows
- **WHEN** the GUI shows the preview
- **THEN** it says that the undo changes nothing, and offers no undo button
- **AND** an undo that ends with a `revertCount` of zero is not reported as done

#### Scenario: An undo only puts back an interrupted restore

- **GIVEN** the undo preview has a null `revertedRestoreRunId` and a `revertCount` above zero
- **WHEN** the GUI shows the preview
- **THEN** it offers the undo

## MODIFIED Requirements

### Requirement: Per-module restore selection during Apply

When the user selects "Install apps and restore settings" and modules are available, the GUI SHALL display per-module checkboxes and pass selection as --restore-filter. Every module SHALL remain unchecked until the user explicitly selects it. When a selected module has an engine-reported `legacy_unverified` resolution, that same unchecked module selection SHALL be the explicit consent to use the legacy restore lane, and the GUI SHALL display the engine-authored compatibility warning before execution. The GUI SHALL NOT require an additional expert flag or silently exclude legacy modules.

#### Scenario: Module selector appears with all unchecked

- **GIVEN** preview result contains restoreModulesAvailable with entries
- **WHEN** user selects "Install apps and restore settings"
- **THEN** ConfigModuleSelector renders with all modules unchecked

#### Scenario: Selected modules passed as --restore-filter

- **GIVEN** user has checked modules "vscode" and "git" in the selector
- **WHEN** user clicks Apply
- **THEN** engine command includes `--enable-restore --restore-filter vscode,git`

#### Scenario: No modules selected omits --enable-restore

- **GIVEN** user has "apps and settings" intent, zero modules checked and no tick for the files outside app settings
- **WHEN** user clicks Apply
- **THEN** engine command does NOT include `--enable-restore`
- **AND** apply proceeds as install-only

#### Scenario: No available modules hides selector

- **GIVEN** preview result has no restoreModulesAvailable or empty array
- **WHEN** restore intent is "apps and settings"
- **THEN** ConfigModuleSelector is not rendered

#### Scenario: Display names from configModuleMap

- **GIVEN** preview result contains configModuleMap with displayName fields
- **WHEN** ConfigModuleSelector renders
- **THEN** human-readable display names are shown

#### Scenario: Legacy module remains available but unchecked

- **GIVEN** preview reports a module resolution as `legacy_unverified`
- **WHEN** user selects "Install apps and restore settings"
- **THEN** the GUI displays the engine-authored compatibility warning for that module
- **AND** leaves the module unchecked
- **AND** permits the user to select it explicitly

#### Scenario: Unselected legacy module remains install-only

- **GIVEN** a legacy module is available and remains unchecked
- **WHEN** user clicks Apply
- **THEN** the GUI does not include that module in `--restore-filter`
- **AND** does not enable restore solely because the legacy payload exists
