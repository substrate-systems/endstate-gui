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

#### Scenario: A setup holds settings of an app as a captured set

- **GIVEN** a `config-set` row with a `module` that `restoreModulesAvailable` does not list
- **WHEN** the preview or the result is shown
- **THEN** the GUI offers and names the settings of this module like those of a listed one, under a name made from the module's id, without a text of the setup
- **AND** a `config-set` row without `module` is not offered, and the preview says that this version does not know these settings and that they stay in the setup

#### Scenario: The app of ticked settings is not on the computer

- **GIVEN** a finished run whose `configResolutions` give a ticked module the status `skipped` and the reason `target_not_detected`
- **WHEN** the result is shown
- **THEN** it names these settings, says that Endstate did not find the app, and says to install it, start it once and set up again
- **AND** a preview says nothing of this, because the same run can install the app

#### Scenario: A setup holds only files outside app settings

- **GIVEN** a preview with such rows and without settings of an app
- **WHEN** the preview is shown
- **THEN** the GUI offers the choice to restore settings, with the list and its unchecked checkbox

#### Scenario: A setup names settings with a text that is no module ID

- **GIVEN** a module entry whose ID holds a comma or a space, or does not start with a letter or a digit
- **WHEN** the preview is shown
- **THEN** the GUI offers no settings under this ID, and lists the files beside the unchecked checkbox
- **AND** no run gets this ID in `--restore-filter`
- **AND** the GUI takes the offered settings from the engine's answer only, not from the files of the setup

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

When a run leaves out an app, the result SHALL name, under its verdict, each ticked module of which settings stayed out, with what to do. It SHALL give an app left out as the reason only when bringing that app would bring the settings back. The `selected` values of `restoreEntries` decide, else `configResolutions`. Without both, the GUI SHALL say only that the settings may not have been restored.

#### Scenario: The app of ticked settings is left out

- **GIVEN** the person ticks the settings of an app and leaves out the app
- **WHEN** the result has rows of its module with `selected: false`
- **THEN** the GUI says under the verdict that the settings of this app were not restored because the person left it out
- **AND** it says to set up again with the app
- **AND** this holds also when the engine gives no reason

#### Scenario: The result has no list

- **GIVEN** the person ticks the settings of an app and leaves out the app
- **WHEN** the result has neither rows nor `configResolutions` for its module, also when the run fails
- **THEN** the GUI says that these settings may not have been restored, with the same reason and advice

#### Scenario: The setup only claims the settings for an app

- **GIVEN** the person ticks a module and leaves out an app
- **WHEN** the module has only `claimedModule` rows, also with the reason `restore_filtered`
- **THEN** neither the preview nor the result says that an app left out is the reason
- **AND** the text about the box covers these files

#### Scenario: No app in the list owns the settings of a run without a list

- **GIVEN** the person ticks settings that belong to no app in the list, and leaves out an app
- **WHEN** the result has neither rows nor `configResolutions` for them
- **THEN** the result says nothing about apps left out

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

- **GIVEN** the undo preview has only `kept` or skipped rows and a `revertedRestoreRunId`
- **WHEN** the GUI shows the preview
- **THEN** it says that the undo changes nothing
- **AND** it offers a button that sends the `revert`, so that the next undo reaches the setup before it
- **AND** after that `revert` it does not report an undo as done, and offers to look at the undo before it

#### Scenario: Everything left is pending

- **GIVEN** the undo preview has only `pending` rows and a null `revertedRestoreRunId`
- **WHEN** the GUI shows the preview
- **THEN** it says that the undo changes nothing, and offers no undo button

#### Scenario: An undo only puts back an interrupted restore

- **GIVEN** the undo preview has a null `revertedRestoreRunId` and a `revertCount` above zero
- **WHEN** the GUI shows the preview
- **THEN** it offers the undo

## MODIFIED Requirements

### Requirement: Per-module restore selection during Apply

When the person turns the settings on, the GUI SHALL display per-module checkboxes and pass the selection as `--restore-filter`. The settings of the setup's apps SHALL start ticked, also those with a `legacy_unverified` resolution: turning the settings on is the yes to them. Settings that belong to no app, and the files that the setup writes itself, SHALL start without a tick. What the person unticked SHALL stay unticked. The GUI SHALL show the engine's compatibility warning before the run.

#### Scenario: The settings of apps start ticked

- **GIVEN** the setup has settings of two apps and one Windows settings module
- **WHEN** the person turns the settings on
- **THEN** the settings of both apps are ticked, and the Windows settings are not

#### Scenario: Module selector appears with all unchecked

- **GIVEN** the setup has only settings that belong to no app
- **WHEN** the person turns the settings on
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

#### Scenario: Settings that the engine cannot compare start ticked too

- **GIVEN** the engine reports the settings of an app as `legacy_unverified`
- **WHEN** the person turns the settings on
- **THEN** the settings are ticked, and the GUI shows the engine's compatibility warning for them

#### Scenario: Legacy module remains available but unchecked

- **GIVEN** the person took the tick away from settings with a `legacy_unverified` resolution
- **WHEN** the engine looks again
- **THEN** the GUI leaves the module unchecked
- **AND** permits the person to select it again

#### Scenario: Unselected legacy module remains install-only

- **GIVEN** a legacy module is available and remains unchecked
- **WHEN** user clicks Apply
- **THEN** the GUI does not include that module in `--restore-filter`
- **AND** does not enable restore solely because the legacy payload exists
