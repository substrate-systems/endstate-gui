## ADDED Requirements

### Requirement: Per-module restore selection requires a matching restore-enabled preview

When the user selects **Install apps and restore settings**, the GUI SHALL request a fresh restore-enabled preview before presenting module approval. When that matching preview reports modules, the GUI SHALL display per-module checkboxes and pass explicit selections as `--restore-filter`. The matching preview SHALL start with every app's settings checked that the engine can bring back, also those that it reports as `legacy_unverified`; that choice is the consent to them, and one line below it SHALL say what it means. Settings that belong to no app SHALL remain unchecked until the user selects them. A module that the user unchecked SHALL stay unchecked until the user checks it again or starts with another profile, through every retry, new preview, skipped app, changed match and change between the two choices, also when it was not offered in between. The GUI SHALL keep the engine-authored compatibility message of each such module available before execution. The GUI SHALL NOT reuse module, target, or compatibility state from an install-only or different-profile preview, require an additional expert flag, or silently exclude legacy modules.

#### Scenario: Restore intent requests a matching preview
- **GIVEN** the current result came from an install-only preview
- **WHEN** the user selects **Install apps and restore settings**
- **THEN** the GUI requests one fresh dry run with `--enable-restore`
- **AND** clears stale module approvals, target mappings, and compatibility rows while that preview runs

#### Scenario: Module selector starts with the settings of the apps
- **GIVEN** the restore-enabled preview offers the settings of two apps and one Windows settings module
- **WHEN** that matching preview completes
- **THEN** ConfigModuleSelector renders with both apps' modules checked and the Windows settings unchecked

#### Scenario: The settings are looked at again
- **GIVEN** the user unchecked one of two modules, and the preview completed with errors
- **WHEN** the user presses "Retry settings preview"
- **THEN** the other module is still checked and the first one is still unchecked
- **AND** a module that the earlier preview did not offer is checked

#### Scenario: An unchecked module goes away and comes back
- **GIVEN** the user unchecked a module, and then skipped its app, so that the module was no longer offered
- **WHEN** the user goes back to the default match, also when a preview in between failed
- **THEN** the module is offered again and is still unchecked

#### Scenario: Application curation survives settings preview
- **GIVEN** the user curated the installable application selection before enabling restore
- **WHEN** the matching restore-enabled preview completes for the same profile
- **THEN** application selections whose stable IDs remain present are preserved
- **AND** new or missing IDs are reconciled without guessing package identity

#### Scenario: Selected modules passed as --restore-filter
- **GIVEN** the user has checked modules `vscode` and `git` in the selector
- **WHEN** the user clicks Apply
- **THEN** the engine command includes `--enable-restore --restore-filter vscode,git`

#### Scenario: No modules selected omits --enable-restore
- **GIVEN** the user has **Install apps and restore settings** intent but zero modules checked
- **WHEN** the user clicks Apply
- **THEN** the engine command does NOT include `--enable-restore`
- **AND** apply proceeds as install-only

#### Scenario: No available modules hides selector
- **GIVEN** the matching restore-enabled preview offers no settings
- **WHEN** restore intent is **Install apps and restore settings**
- **THEN** ConfigModuleSelector is not rendered

#### Scenario: Display names from restoreModulesAvailable
- **GIVEN** the matching restore-enabled preview contains `restoreModulesAvailable[].displayName` values
- **WHEN** ConfigModuleSelector renders
- **THEN** those human-readable display names are shown

#### Scenario: Settings that the engine cannot check
- **GIVEN** the matching restore-enabled preview reports a module resolution as `legacy_unverified` and `planned`
- **WHEN** the settings selector renders
- **THEN** the module is checked, and the user can uncheck it
- **AND** the line below the choice reads "Endstate cannot check that these settings fit the app versions here. It keeps a copy of what it replaces, and Undo brings it back."
- **AND** the engine-authored compatibility message for that module is available

#### Scenario: Unselected legacy module remains install-only
- **GIVEN** a legacy module is available and remains unchecked
- **WHEN** the user clicks Apply
- **THEN** the GUI does not include that module in `--restore-filter`
- **AND** does not enable restore solely because the legacy payload exists

#### Scenario: Switching back to apps only clears restore consent
- **GIVEN** one or more modules or restore targets were selected
- **WHEN** the user selects **Install apps only** or loads another profile
- **THEN** nothing is selected and restore targets are cleared
- **AND** a later restore-enabled preview of the same profile starts from the settings of the apps again, without those that the user unchecked

## REMOVED Requirements

### Requirement: Per-module restore selection during Apply

**Reason**: Module approval now follows a fresh restore-enabled preview, which starts with the settings of the apps checked instead of none, and display names come from `restoreModulesAvailable[].displayName` rather than `configModuleMap`, so the earlier scenarios no longer describe the behavior.

**Migration**: Use **Per-module restore selection requires a matching restore-enabled preview**.
