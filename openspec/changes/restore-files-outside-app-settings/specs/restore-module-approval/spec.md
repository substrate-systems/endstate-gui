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
- **THEN** the GUI says that these files of the app stay out

#### Scenario: The checkbox is ticked

- **WHEN** the person ticks the checkbox and applies
- **THEN** the engine command includes `--enable-restore` and a `--restore-filter` with the ticked modules and the advertised word
- **AND** this holds also when no module is ticked

#### Scenario: The checkbox is not ticked

- **WHEN** the person applies without a tick
- **THEN** `--restore-filter` does not hold the advertised word
- **AND** the GUI shows the warning `restore_entries_not_selected` in words that name the checkbox

#### Scenario: The engine has no such word

- **GIVEN** an engine that does not advertise `features.restoreFilter`
- **WHEN** the preview is shown
- **THEN** the GUI shows no such checkbox and sends the same commands as before

### Requirement: An undo says what it leaves

The GUI SHALL list each `revert` result with status `kept` or `pending`, with its `reason` and `remediation`, before and after an undo, and SHALL NOT count it as undone. The GUI SHALL show the `warnings` of a `revert`. The GUI SHALL report nothing to undo only when `revertedRestoreRunId` is null and `revertCount`, `keptCount` and `pendingCount` are all zero or absent.

#### Scenario: An undo keeps a file

- **GIVEN** the undo preview has one `dry-run` row and one `kept` row
- **WHEN** the GUI shows the preview
- **THEN** it counts one setting to restore
- **AND** it lists the kept file with the engine's reason

#### Scenario: An undo only puts back an interrupted restore

- **GIVEN** the undo preview has a null `revertedRestoreRunId` and a `revertCount` above zero
- **WHEN** the GUI shows the preview
- **THEN** it offers the undo
