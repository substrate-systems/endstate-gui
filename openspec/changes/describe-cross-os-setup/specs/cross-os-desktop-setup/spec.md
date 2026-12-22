## ADDED Requirements

### Requirement: Linux uses the engine's discovery and setup workflows

The desktop app SHALL offer capture and setup through its standard controls on Linux. The engine SHALL determine discovery sources, ownership, portability and package availability. The GUI SHALL display reported gaps and unsupported operations without claiming they succeeded.

#### Scenario: A setup contains a mix of transferable and unresolved items

- **WHEN** the user previews the setup on the current computer
- **THEN** the GUI shows the engine's matches, skipped items and relevant settings
- **AND** the GUI leaves uncertain outcomes visible

#### Scenario: The plan skips an app

- **WHEN** the preview lists an app the plan skips
- **THEN** every list names the app by the engine's display name, or by its id when the engine sends none
- **AND** the row gives the reason in plain words and the engine's note, wrapped in full
- **AND** the row leaves out the engine's wording for the command line, such as a choices file

#### Scenario: An app needs a native system package

- **WHEN** the engine reports a native package transport and a separate approval requirement
- **THEN** the GUI shows the reported installer and package details
- **AND** choosing the app SHALL NOT grant administrator approval or trigger elevation

### Requirement: Linux asks before the one-time setup

The GUI SHALL read the setup state from the codes of the engine's `backend_setup_*` warnings, never from message text. It SHALL send `--bootstrap-backends` or `--no-bootstrap` only after the user answered a preview that reported `backend_setup_required`, and it SHALL send neither for a dry run or to an engine that reports no such warning. It SHALL NOT ask for, read or forward a password. It SHALL show the engine's message for the setup word for word, with each command in it ready to copy.

#### Scenario: A preview reports that a setup is needed

- **WHEN** the preview envelope has a `backend_setup_required` warning and apply is not a dry run
- **THEN** the message stands beside the run buttons, which read "Set up and apply" and "Apply without setup"
- **AND** no button applies without giving an answer, and "Apply without setup" appears only when the run would change something without the setup

#### Scenario: The programs that wait are named

- **WHEN** the GUI shows the engine's message and the same run reports programs with the reason `backend_unavailable`
- **THEN** one line under the message names them, at most eight and then "and N more" for the further names it has
- **AND** the GUI states no total of its own

#### Scenario: The consented setup runs

- **WHEN** an apply that carries consent has reported no program yet
- **THEN** the GUI says that the one-time setup is running and can take several minutes, without a progress figure

#### Scenario: The user declines the setup

- **WHEN** an apply ran with `--no-bootstrap` and left programs out for it
- **THEN** the result says that the setup was not run and that what needs it was skipped
- **AND** it offers "Set up and apply", which repeats the same selection with consent

#### Scenario: A setup did not finish

- **WHEN** the apply envelope reports `backend_setup_cancelled`, `backend_setup_not_authorized` or `backend_setup_failed`
- **THEN** the result shows the message and offers "Try again", which repeats the same selection with consent

#### Scenario: A system update comes first

- **WHEN** the apply envelope reports `backend_setup_blocked`
- **THEN** the result shows the message, which says how to finish the update, and offers "Check again", which previews the setup again with the same selection

#### Scenario: The setup needs a terminal

- **WHEN** a preview or an apply envelope reports `backend_setup_manual`
- **THEN** the GUI shows the message with its command ready to copy and offers "Check again", which previews the setup again with the same selection

#### Scenario: A program was skipped or failed for a package reason

- **WHEN** an item carries the reason `backend_unavailable`, `build_failed` or `file_conflict` on a surface that explains the reason
- **THEN** the GUI says it in plain words and names no package backend
- **AND** `backend_unavailable` reads "Needs the one-time setup" when the run reports the setup or the user declined it, and "This computer is not set up for it yet." otherwise

### Requirement: Each app is one row and one count

The GUI SHALL show the manifest entries that are surely one app as one row and one count, on every list and result of a preview, a run and a verify. A name alone SHALL NOT join two entries, and a module SHALL NOT join two different packages of one manager. A choice or a tick on the row SHALL apply to each of its entries. The envelope stays as sent, and the run's outcome is the engine's.

#### Scenario: A capture lists one app from two sources

- **WHEN** two entries name the same module or the same package, or a Chocolatey id and a winget id of the form `Name.Name` name one program
- **THEN** the GUI shows one row that names both sources and counts one app
- **AND** the row takes the state that matters most to the person: failed, then needs a decision, then to install, then present, then left out

#### Scenario: The plan holds Endstate itself on Linux or macOS

- **WHEN** an entry belongs to the module `apps.endstate`
- **THEN** the GUI shows it as present with "You are using it now." and offers no tick or choice for it
- **AND** a verify check of it that the engine skipped is left out of the list and its counts

### Requirement: A portable transfer preserves the full backup

The GUI SHALL save the engine's portable bundle intact. It SHALL preserve the full backup used for the automatic backup push and scheduled checks. The GUI SHALL NOT offer to push a transfer as a backup, because that would replace the hosted full backup with the reduced file.

#### Scenario: An export contains only applications

- **WHEN** a portable capture includes apps and no preferences
- **THEN** the GUI reports that no portable preferences were captured
- **AND** the GUI offers the transfer file without changing the scheduled backup

#### Scenario: A transfer would replace the scheduled backup

- **WHEN** the user chooses the saved schedule path for a portable transfer
- **THEN** the GUI asks for another path and leaves the existing file intact

#### Scenario: A transfer bundle is unreadable

- **WHEN** the GUI cannot read the portable bundle for download
- **THEN** the GUI reports the failure and offers a retry without fabricating a manifest

### Requirement: Destination choices are private and explicit

The GUI SHALL present only options supplied by the engine for the current destination. Alternative choices, lossy matches and non-free packages SHALL require explicit selection. The GUI SHALL keep each choice in private local app data for that destination profile.

#### Scenario: A preference needs a playback device

- **WHEN** the engine offers destination playback devices for a setting
- **THEN** the GUI offers the listed devices and an option to make no choice, which leaves the setting skipped
- **AND** the GUI previews the saved destination choice before applying it

#### Scenario: An app needs both lossy and non-free consent

- **WHEN** the engine reports both requirements for an app
- **THEN** the GUI presents separate controls for each approval
- **AND** approving one does not supply the other or grant administrative permission

#### Scenario: One control changes while another choice exists for the same app

- **WHEN** the user picks a playback device for an app that has a lossy or non-free approval, or changes the approval for an app that has a playback device
- **THEN** the GUI keeps the other choice
- **AND** a skip or an alternative replaces the device, which the engine refuses to combine, and choosing a device for an app that has a skip or an alternative replaces that skip or alternative

#### Scenario: The user changes an app choice

- **WHEN** the user selects an engine-supplied option, skips the app or clears a saved choice
- **THEN** the GUI refreshes the preview with the updated choices
- **AND** apply and verify use those choices for the same destination profile

### Requirement: Settings outcomes and run undo use the engine's result

The GUI SHALL show portable settings outcomes from the completed command. It SHALL show failed, skipped and unknown outcomes separately, using the engine's message for an action when it sends one. It SHALL preserve the existing explicit consent to restore selected modules and SHALL keep Undo settings for restored configuration files.

#### Scenario: The user reviews undo for a completed run

- **WHEN** the engine returned a state run ID and the user requests undo
- **THEN** the GUI requests a rollback dry run for that ID, and then a revert dry run
- **AND** it offers confirmation only for a part whose preview succeeded and lists what that part would change
- **AND** a confirmed undo uses the same ID and shows the engine's terminal result of each part

#### Scenario: An undo preview cannot run or cannot list packages

- **WHEN** the engine refuses the undo preview, or returns a preview that reports `partial`
- **THEN** the GUI shows the engine's message and offers no confirmation of that part
- **AND** when no part can be confirmed, it headlines the undo as an unavailable preview

#### Scenario: A preview that switches a native package generation

- **WHEN** a successful preview names a native package generation, whether or not it lists side-lane packages to remove
- **THEN** the GUI says the generation switch removes packages the preview does not name, before it offers confirmation

#### Scenario: Undo keeps a preference

- **WHEN** a confirmed undo succeeds and reports a preference as kept
- **THEN** the GUI headlines the undo as partially completed and shows each kept row with its reason and the engine's warning that the run's apps stay installed, and offers no new undo preview because the engine closed the run

#### Scenario: The user left settings restoration off

- **WHEN** a setup runs without settings restoration
- **THEN** the engine reports each setting skipped with reason `restore_disabled` and the outcome it computes, and the GUI shows that outcome as sent
- **AND** each skipped setting row names that reason

#### Scenario: The setup has a gap or a failure

- **WHEN** the engine reports the setup as partial
- **THEN** the GUI names the reason on each skipped or failed row, and the setup card checks failures before `partial`, so a run with a failed item reads "Setup completed with errors"
- **AND** the overview shows an error when an app or a setting failed, and a warning state headlined as needing review when the run is partial with no failure
- **AND** an outcome the GUI does not know shows the overview as needing review, for a live apply and for an apply that the dry-run preference made a preview
- **AND** a dry run with skipped items shows the overview as success, because nothing was changed and the preview lists each skipped item

#### Scenario: Verify after a setup

- **WHEN** a live setup returned a run ID and the user chooses Verify setup
- **THEN** the GUI runs verify for the same profile with the saved choices and the same app selection, and with `--no-restore` when the setup did not restore settings, or `--restore-filter` with the restored modules after a partial restore
- **AND** it headlines the result as unavailable, as finding issues, as incomplete, as complete or as complete with a count of items not checked, and names each failed check with the engine's message
- **AND** it lists each skipped item the engine returns, with the engine's message or a reason
- **AND** an error envelope is headlined as unavailable, not as issues found

#### Scenario: Saved choices cannot be read at start-up

- **WHEN** the start-up verify cannot read the profile's saved choices
- **THEN** the GUI runs that verify without them, so skipped or replaced apps are judged against the original manifest
- **AND** the setup preview for that profile is blocked with the app's error until the file is replaced
- **AND** the app warns that the check ran without the choices, and the overview's verify result reflects the original manifest

#### Scenario: Undo settings leaves a desktop setting for later

- **GIVEN** the engine reports one or more items of a settings undo as `pending`
- **WHEN** the GUI shows the undo preview or its result
- **THEN** it does not count those items as undone, says how many have to wait, and shows each distinct cause with the engine's next step
- **AND** when every item is pending it says that the settings cannot be undone right now, never that there is nothing to undo
- **AND** it offers to undo the setup before that one only when the engine advertises `--skip-pending`, and never from a setup's own results

#### Scenario: Undo settings meets a desktop setting that changed since

- **WHEN** the engine reports an item of a settings undo as `kept`
- **THEN** the GUI does not count it as undone, says that it stays as the person changed it, and still calls the undo complete

#### Scenario: Undo settings only finishes an interrupted restore

- **WHEN** the engine names no restore run but reports a `revertCount` above 0, and the user chose Undo changes from the profile list
- **THEN** the GUI offers and confirms the undo, and never says that there is nothing to undo

#### Scenario: Run undo is hidden on Windows

- **WHEN** the setup result is shown and the engine reports a host OS other than Linux or macOS, or reports none
- **THEN** the GUI offers Undo settings, which runs the revert alone, but not run undo, until the Windows acceptance run has passed

#### Scenario: A confirmed undo ends partial or fails

- **WHEN** a part of a confirmed undo fails, reports `partial`, or returns no result
- **THEN** the GUI shows the engine's result or that none arrived and offers a new undo preview, so the engine decides whether that part is still outstanding, and a confirmation is offered only after that preview succeeds
- **AND** a complete undo offers no further preview

#### Scenario: Run undo is available only for the run just applied

- **WHEN** the user leaves the setup result or restarts the app
- **THEN** the GUI no longer offers run undo for that run
- **AND** on Linux and macOS the CLI can still undo it, because it shares the app's state directory; on Windows the GUI's state is separate and no tool undoes the run

#### Scenario: A reason the GUI has no words for

- **WHEN** the engine reports a reason or warning code that the GUI has no text for
- **THEN** the GUI shows the engine's own message
- **AND** when the engine sent no message, it says that this version of Endstate cannot explain why and to update the app, never an empty line or the code itself

#### Scenario: A result is unknown

- **WHEN** the engine returns no result envelope or an outcome the GUI does not know
- **THEN** the setup card shows the result as unknown and does not count it as success
- **AND** the overview shows an outcome the GUI does not know as needing review, and a missing envelope as an error with the unknown message as its detail

### Requirement: Run undo covers both of a run's parts

Where run undo is offered, the GUI SHALL undo both what `rollback` and what `revert` can undo of that run. It SHALL run `revert` only for a restore that the engine names as that run's, and SHALL say which part was undone and which was not.

#### Scenario: Undo covers both parts of a run

- **GIVEN** a run installed apps or applied preferences, and also restored settings or files
- **WHEN** the user confirms the undo
- **THEN** the GUI runs the rollback for the run ID, previews the revert again, and then runs the revert
- **AND** the setup card and its rows stop describing each undone part as done
- **AND** it says that files Home Manager activated on Linux stay as they are, because neither command reverts them

#### Scenario: A run that only restored files

- **WHEN** the rollback preview answers that there is no apply run to undo, the run installed no app and applied no preference, and the revert preview names that run
- **THEN** the GUI offers and confirms the revert alone and shows no rollback error

#### Scenario: The latest restore is not from this run

- **WHEN** the revert preview names another run, or names another run at the check just before the live revert
- **THEN** the GUI does not run the revert
- **AND** when the run restored settings or files, it says that they stay

#### Scenario: One part of an undo fails or is held back

- **WHEN** one of the two commands refuses or fails, or leaves settings waiting for their desktop
- **THEN** the GUI still runs the other command and says which part was undone and which was not
- **AND** a new preview covers only what is not yet undone
- **AND** when a command returns no result of the engine's, the GUI says that Endstate did not report what happened, not that the part stayed as it was

#### Scenario: Undo settings on a setup's own results

- **WHEN** the user chooses Undo settings on the results of a run that has a state run ID
- **THEN** the GUI offers to revert only a restore that names that run, and checks this again just before the live revert
- **AND** otherwise it says that nothing was undone, and it never offers to pass over to an earlier run

#### Scenario: Undo changes from the profile list

- **WHEN** the revert preview names a run that the rollback can also undo
- **THEN** the GUI shows both parts of that run on one undo card
- **AND** when the apps to undo belong to a different run from the restore, or the engine refuses the revert, it offers the app undo apart and says that it is not part of the settings undo
