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

#### Scenario: A suggestion needs the administrator password

- **WHEN** the engine names `packagekit` as the installer of a suggestion that is not on this computer
- **THEN** the suggestion says so before the person chooses it, in every place that offers it

#### Scenario: A program waits for the administrator

- **WHEN** a skipped app, or the suggestion chosen for it, has the reason `native_preview_required` or `native_approval_unavailable`, or has the reason `native_unknown` and a package name
- **THEN** the row says before and after a run that the person installs it, and "Check again" previews the setup again with the same choices
- **AND** it has a line for a terminal, ready to copy, only when `mapping.native` names the transport `dnf5` or `apt`, a package name without a character that a shell or the package manager could read as anything else, and no package that it replaces
- **AND** without that line it names the package, when the engine does, and the software centre of the system
- **AND** the page of the run names it, or says how many there are, while the run installs the other apps
- **AND** the GUI never runs the line

### Requirement: The GUI asks before the one-time setup

The GUI SHALL read the setup state from the codes of the engine's `backend_setup_*` warnings, never from message text. It SHALL send `--bootstrap-backends` or `--no-bootstrap` only after the user answered a preview that reported `backend_setup_required`, and it SHALL send neither for a dry run or to an engine that reports no such warning. It SHALL NOT ask for, read or forward a password. It SHALL show the engine's message for the setup, with each command in it ready to copy.

#### Scenario: A preview reports that a setup is needed

- **WHEN** the preview envelope has a `backend_setup_required` warning and apply is not a dry run
- **THEN** a row beside the run button asks about it with "Set it up" and "Leave these apps out", when the run would change something without the setup, and the button counts only what needs no setup
- **AND** a press on "Set it up" starts nothing: the apps are then ready, and a line says that the run does the setup first and what the engine says of it, such as a lasting right
- **AND** a run that would change nothing else has that line without the question
- **AND** every run sends an answer: consent after "Set it up" or when nothing else would change, and else the refusal

#### Scenario: The setup is Chocolatey on Windows

- **WHEN** a `backend_setup_*` warning has the driver `chocolatey`
- **THEN** the same row, buttons and outcomes appear as for the setup on Linux
- **AND** no sentence of the GUI about it speaks of a password, and each one is also true without WinGet, after a no and under a rule of the computer
- **AND** an engine without this warning gets no question and no flag

#### Scenario: The programs that wait are named

- **WHEN** the GUI shows the engine's message and the same run reports programs with the reason `backend_unavailable`
- **THEN** a button beside the message opens a list that names them, one entry for each, at most eight and then "and N more" for the further names it has
- **AND** each name is quoted and stands outside the engine's message
- **AND** the GUI states no total of its own

#### Scenario: The screen counts other apps than the message

- **WHEN** the message of a `backend_setup_*` warning in a preview, a run or a check has another number than the apps that wait for the setup on that screen
- **THEN** a sentence of the GUI without a number stands in place of the one with it, and each command of the message stays ready to copy
- **AND** the list beside it names the apps that the screen counts

#### Scenario: The consented setup runs

- **WHEN** an apply that carries consent has reported no program yet
- **THEN** the GUI says that the one-time setup is running and can take several minutes, without a progress figure

#### Scenario: The user declines the setup

- **WHEN** an apply ran with `--no-bootstrap` and left programs out for it
- **THEN** the result says that the setup was not run and that what needs it was skipped
- **AND** it offers "Set up and install", which repeats the same selection with consent

#### Scenario: A setup did not finish

- **WHEN** the apply envelope reports `backend_setup_cancelled`, `backend_setup_not_authorized` or `backend_setup_failed`
- **THEN** the result shows the message and offers "Try again", which repeats the same selection with consent

#### Scenario: Something else comes first

- **WHEN** the apply envelope reports `backend_setup_blocked`
- **THEN** the result shows the message, which says what to do first, and offers "Check again", which previews the setup again with the same selection

#### Scenario: The setup needs a terminal

- **WHEN** a preview or an apply envelope reports `backend_setup_manual`
- **THEN** the GUI shows the message with its command ready to copy and offers "Check again", which previews the setup again with the same selection

#### Scenario: A program was skipped or failed for a package reason

- **WHEN** an item carries the reason `backend_unavailable`, `build_failed` or `file_conflict` on a surface that explains the reason
- **THEN** the GUI says it in plain words and names no package backend
- **AND** `backend_unavailable` reads "Needs the one-time setup" when the run reports the setup or the user declined it, and "This computer is not set up for it yet." otherwise

### Requirement: A name from a setup never reads as Endstate's own words

Whoever made a setup wrote the names in it: of apps, packages, settings, files and the setup itself. The GUI SHALL show such a name on one line, without control or direction characters, and with at most 80 characters. Inside a sentence the name SHALL stand in quotation marks that the name itself cannot close. The GUI SHALL still join rows by, and send the engine, the text as the setup holds it.

#### Scenario: A name spans lines or turns the reading direction

- **WHEN** a setup names an app with a line break, a control character or a direction character
- **THEN** its rows show the name on one line without them
- **AND** a name without anything left to show falls back to the id
- **AND** the same holds for the name from `profile inspect`, the words of a module id, and the ids, package references and warnings under "Details"

#### Scenario: A name stands in a sentence

- **WHEN** a notice, a warning or the undo of a setup names an app, a setting, a file or a setup inside a sentence
- **THEN** the name is in quotation marks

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

### Requirement: Only settings that the engine can bring back are offered

The GUI SHALL offer, count, check and send only settings that the engine names and can bring back. The engine speaks of them in the list `restoreModulesAvailable`, in config resolutions, in preference rows and in `config_not_carried` warnings. A no in one of the others SHALL win over the list, which on Linux can hold settings that do not come. The GUI SHALL NOT read settings from the file's `metadata.json`, which says nothing about this computer.

#### Scenario: A file with settings from another system
- **GIVEN** a Windows file with the settings of three apps, and a preview on Linux that names one preference of one of them
- **WHEN** the preview completes
- **THEN** the GUI offers the settings of that one app, and says that settings of the others do not come along
- **AND** no count and no `--restore-filter` includes the others

#### Scenario: The engine lists settings that it does not carry
- **GIVEN** a Windows file that names no source system, and a preview on Linux whose `restoreModulesAvailable` holds a module that a `config_not_carried` warning names
- **WHEN** the preview completes
- **THEN** that module is not offered, not counted and not listed as "Settings only", and no `--restore-filter` includes it
- **AND** the warning shows the app's name in place of the module id

#### Scenario: A resolution takes back what the list holds
- **GIVEN** a listed module whose only config resolution is `incompatible`, failed, or skipped for a reason that no later step of the run can change
- **WHEN** the restore-enabled preview completes
- **THEN** that module is not offered, and the card with the engine's message about it still has its name

#### Scenario: A file with settings from this system
- **GIVEN** a Linux file with the settings of two apps, and a preview without `restoreModulesAvailable` that has a config resolution for each
- **WHEN** the user selects **Install apps and restore settings**
- **THEN** both are offered and checked, and `--restore-filter` names both

#### Scenario: The apps wait for the one-time setup
- **GIVEN** a computer without the package manager, an app row with the reason `backend_unavailable`, and a config resolution with the reason `target_detection_failed`, because the engine cannot look for the app yet
- **WHEN** the user selects **Install apps and restore settings**
- **THEN** its settings are offered and checked, because the run sets the package manager up, installs the app and looks again
- **AND** without such an app row, or when their own app does not wait, that reason means that the settings cannot come back, and they are not offered
- **AND** settings that belong to no app wait for no package manager, so with that reason they are not offered

#### Scenario: The engine refuses the run
- **GIVEN** a run with some apps left out that the engine refuses
- **WHEN** the error is shown and the user presses "Back to your choices"
- **THEN** a new preview opens with the same apps and settings unchecked as before

### Requirement: Settings have a name on every screen

The GUI SHALL show the settings of a module by a name and never by the module id. It SHALL take the name that the engine lists, else the one from the engine's `profile inspect`, else the name of the app, else the words of the id. Each of these comes from the setup, so the rule for a name from a setup SHALL hold for it, wherever the name was found.

#### Scenario: The engine names a module only in its look into the file
- **GIVEN** a preview that has a config resolution for a module and no name for it, and an engine that supports `profile inspect`
- **WHEN** the settings are offered
- **THEN** the box, the cards and the engine's warnings show the name from `profile inspect`

#### Scenario: No source has a name
- **GIVEN** the module `desktop.example-clock` and an engine that names it nowhere
- **WHEN** its settings are offered
- **THEN** the box reads "Example clock"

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
- **THEN** the GUI shows each kept row with its reason and the engine's warning that the run's apps stay installed, and offers no new undo preview because the engine closed the run
- **AND** it headlines the undo as partly undone only when the answers report something else as undone, and otherwise says that nothing was undone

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
- **AND** the saved values that the check leaves out each time have one quiet line together, which says that Endstate does not check them here, and are in no count of checks, and no name of a kind of check stands on the screen
- **AND** an error envelope is headlined as unavailable, not as issues found

#### Scenario: Saved choices cannot be read at start-up

- **WHEN** the start-up verify cannot read the profile's saved choices
- **THEN** the GUI runs that verify without them, so skipped or replaced apps are judged against the original manifest
- **AND** the setup preview for that profile is blocked with the app's error until the file is replaced
- **AND** the app warns that the check ran without the choices, and the overview's verify result reflects the original manifest

#### Scenario: Undo settings leaves a desktop setting for later

- **GIVEN** the engine reports one or more items of a settings undo as `pending`
- **WHEN** the GUI shows the undo preview or its result
- **THEN** it does not count those items as undone, says how many have to wait, and shows each distinct cause with the names of its settings and the engine's next step
- **AND** when nothing else of the setup can change, it says that the settings cannot be undone right now, never that there is nothing to undo; this holds also when the engine names the run because of items that are in place or kept
- **AND** a result in which nothing changed says that nothing was undone
- **AND** from the profile list it looks past that setup with `--skip-pending` when the engine advertises the flag, and offers the older setup by name
- **AND** it never looks past the setup from that setup's own results

#### Scenario: Undo settings meets a desktop setting that changed since

- **WHEN** the engine reports an item of a settings undo as `kept`
- **THEN** the GUI does not count it as undone and says that it stays as the person changed it
- **AND** it says that something was put back only when the result reports something as reverted, and otherwise says that nothing was undone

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

#### Scenario: The user leaves the setup result or restarts the app

- **WHEN** the setup result is no longer on screen
- **THEN** Undo changes, in the profile list, offers the undo of the newest setup that still has something to undo
- **AND** on Linux and macOS the CLI can undo the same runs, because it shares the app's state directory; on Windows the GUI's state is separate and no tool undoes a run's apps

#### Scenario: A reason the GUI has no words for

- **WHEN** the engine reports a reason or warning code that the GUI has no text for
- **THEN** the GUI shows the engine's own message
- **AND** when the engine sent no message, it says that Endstate gave no reason, never an empty line, the code itself or a request to update the app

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
- **THEN** the GUI still runs the other command and says what each answer reports as undone, and which part did not finish or did not run
- **AND** a new preview covers only what is not yet undone
- **AND** when a command returns no result of the engine's, the GUI says that Endstate did not report what happened, not that the part stayed as it was

#### Scenario: A rollback leaves a part of its own work

- **WHEN** a confirmed rollback fails, whether its result names removed packages, a preference that an interrupted restore holds back, or nothing that went
- **THEN** the GUI calls the undo partly undone only when the result names something that was undone, lists only what was removed, names each package that did not go, and shows the engine's message with the folder and the ways out
- **AND** it counts the package state that the result names only when the answer shows that the rollback went there: it succeeded, names the generation it recorded, or fails only because that record could not be saved
- **AND** it shows each reason once when the engine's message repeats one or more of the warnings
- **AND** a preference that the engine could not write back is shown as failed with words for an undo, not for an apply
- **AND** it offers a new preview of the same run, because the engine keeps that run open

#### Scenario: A rollback finishes an interrupted restore first

- **WHEN** the rollback preview or result has the warning `interrupted_restore_undone`, or a `setting_conflict` warning that names no module
- **THEN** the GUI shows the engine's message, which names what was put back or kept
- **AND** it counts something as undone only for `interrupted_restore_undone`
- **AND** when the settings of the run were held back by that restore, it asks for a new preview to see what is left of them

#### Scenario: An undo names nothing

- **WHEN** a rollback preview succeeds, names nothing that it would change, and holds no preference back
- **THEN** the GUI says that the undo only marks the setup as undone, so that earlier ones can be undone

#### Scenario: Undo settings on a setup's own results

- **WHEN** the user chooses Undo settings on the results of a run that has a state run ID
- **THEN** the GUI offers to revert only a restore that names that run, and checks this again just before the live revert
- **AND** otherwise it says that nothing was undone, and it never offers to pass over to an earlier run

#### Scenario: Settings held back while the apps are undone

- **WHEN** a confirmed undo removes a run's apps while its settings were held back
- **THEN** the card says that the settings were not undone and why, and offers a new preview for them

### Requirement: An undo belongs to one run

An undo page SHALL belong to one run of the engine, and its offer, title and rows SHALL come from the engine's answers about that run alone. The result of a setup with one run SHALL offer the undo of that run. The result of a setup with more runs, or with a run that gave no answer, SHALL lead to Undo changes instead. No sentence about an undo SHALL count the runs of a setup or say that nothing more of it is left.

#### Scenario: A setup with one run

- **WHEN** the user chooses the undo on the result of a setup with one run whose ID is known
- **THEN** the GUI shows the undo of that run and of no other
- **AND** "Done", "Cancel" and Back go to the result

#### Scenario: A setup with more than one run

- **WHEN** a setup ran again, also when that run failed
- **THEN** the button on its result is "Undo changes" and opens the page that looks at every setup
- **AND** "Done" after an undo there looks again, and goes to the result when the engine names nothing more of this setup

#### Scenario: A run without an answer

- **WHEN** a run of the setup ends without an answer, and the result of a run before it is on screen
- **THEN** the result says that this may no longer be true, and its button is "Undo changes"
- **AND** the GUI does not search for that run

#### Scenario: A result after an undo

- **WHEN** a live undo was started since a result, and the result is on screen again
- **THEN** it says once that an undo was started, that the result may no longer be true, and that Undo changes shows what can still go back
- **AND** it offers no undo of its own
- **AND** this holds whatever came of the undo: done, refused, ended without a change, or its answer lost
- **AND** a look or a preview alone changes nothing on the result

#### Scenario: Undo changes from the page with the saves

- **WHEN** the user opens Undo changes from the page with the saves and an undo ends
- **THEN** "Done" goes back to that page

#### Scenario: A new choice after a run

- **WHEN** the user makes a new choice after a run and goes back before the next run
- **THEN** the result of the run is on screen again, with its undo

#### Scenario: The next run gives no answer

- **WHEN** the user makes a new choice after a run, the next run ends without an answer, and the user goes back
- **THEN** the result of the first run is on screen again, and its button is "Undo changes"

#### Scenario: A look or a run without a result of its own

- **WHEN** a look or a run starts from a result, by whichever button, and ends without a result of its own, also because the setup file changed
- **THEN** Back leads to the result that was there before
- **AND** a preview run counts as a look, because it did nothing

#### Scenario: An undo over a review that covers a result

- **WHEN** the user opens the undo from the command palette while a review covers a result, and a live undo ends
- **THEN** "Done" goes to that result

### Requirement: One function writes the result of an undo

The GUI SHALL turn the live answers of `rollback` and `revert` into the result of an undo in one place, and every screen that shows a result SHALL show that text. Each sentence below the title SHALL state one fact that an answer, or the setup's own result, reports.

#### Scenario: The title of a result

- **WHEN** a confirmed undo ends
- **THEN** the title is "Undo ran into a problem", with the engine's message, when a live command returned an error or no result
- **AND** otherwise it is "Nothing was undone" when no field of an answer shows that something went back
- **AND** otherwise it is "Partly undone" when an entry of the setup that the user asked to undo is neither put back nor left untouched, when a part of the undo did not run, or when the live revert names another run
- **AND** otherwise it is "Partly undone" when the engine gave a warning or a note that can speak of something left, or when files that Home Manager placed stay
- **AND** a status or a warning that the GUI does not know counts as something left, in the list `warnings` and in the field `warning` alike
- **AND** otherwise it is "The settings are back" when the undo was only about settings, because the apps stay
- **AND** otherwise it is "The apps are back to how they were" when nothing says whether the setup also put back settings or files, and the result says that these are not part of the undo
- **AND** it is that title too when a part that a package manager added along with an app can stay, or when a folder of the setup stays because it holds other files
- **AND** it is that title too, with a sentence that the one-time setup stays, when the run's own result said that this setup ran or may have left a part, and the window is still open
- **AND** otherwise it is "Back to how it was"
- **AND** an undo that was asked for no setup counts every entry that waits, and may name any run
- **AND** an answer without one of its lists gives the title that its other fields support

#### Scenario: What a package manager added along with an app

- **WHEN** the field `warning` of a rollback is exactly the engine's sentence that such parts can stay installed
- **THEN** the preview and the result say so in the GUI's own plain words
- **AND** any other text in that field, also one that has this sentence in it, is shown word for word, and the title after the undo is "Partly undone"

#### Scenario: What is left beside an entry

- **WHEN** a live answer has an entry with a state that the GUI does not know
- **THEN** the result says in one line that a setting, or an app preference, may not have gone back
- **AND** what the engine notes at an entry that went back, such as a file that it moved aside, is shown with the name of that file

#### Scenario: The engine has nothing to put back for a file

- **WHEN** the engine skips an entry of a settings undo, for which it gives one reason whatever the cause
- **THEN** the GUI says "Left as it is" with the name of its app, once for all its files, and gives no cause
- **AND** it has the name of the file or setting when nothing says which app it belongs to
- **AND** it does not say this of a path that the same answer put back
- **AND** it does not say this of a path where the file of that setup says that nothing was written, so that an undo that put everything back is shown as whole in its answer and in the history

#### Scenario: The files that a setup placed

- **WHEN** a result or a preview shows the undo of a run that restored files
- **THEN** the GUI counts a file as put back only when an answer of the revert lists it as put back
- **AND** when something went back and the run's own result says that it activated a Home Manager configuration, the result says that the files that Home Manager placed stay as they are
- **AND** a preview never says that files stay while it offers to put them back

#### Scenario: The owner of a setting

- **WHEN** a result lists a setting that waits
- **THEN** the GUI names a setup as its owner only when the entry names a run
- **AND** it calls that setup another one only beside a run that the undo was asked for
- **AND** it names the setup that the undo was asked for as the owner too when the answer covers another run

### Requirement: The result of an undo states what the undo did

The result of an undo SHALL say what the undo did, as its live answers report it. It SHALL NOT say that the computer is as it was before the setup, because only the engine can know that. It SHALL say that the setup is back to how it was only when its live answers report nothing of that run as left, or as possibly left.

#### Scenario: An undo of the settings alone

- **WHEN** an undo has no part for the apps
- **THEN** the result says that this undo does not cover apps or app preferences
- **AND** on Windows it says that Windows Settings can remove an app
- **AND** on Linux and macOS it says that Undo changes in the profile list shows what else can be undone

#### Scenario: An undo after a restart

- **WHEN** the GUI has started again since the setup
- **THEN** the same answers give the same title as before the restart, with two exceptions
- **AND** when only the setup's own result said that it put back no settings or files, the title is "The apps are back to how they were" instead of "Back to how it was"
- **AND** when the one-time setup of a package manager ran in the undone run, the title can be "Back to how it was", without the sentence that the setup stays

### Requirement: Undo changes names the setup and the reason

Undo changes, in the profile list, SHALL show which setup an undo changes before the user confirms it and in its result. It SHALL name the setup by the profile name of its saved run and by the time of the run. It SHALL call a setup the last one, or an earlier one, only when the runs that the app and the engine know prove it. A look that failed, or an answer that the GUI does not know exactly, SHALL be shown with the engine's message and what the user can do next, never as nothing to undo.

#### Scenario: Both parts belong to one setup

- **WHEN** the revert preview names a run whose apps or preferences the rollback can also undo
- **THEN** the GUI shows both parts of that run on one undo card
- **AND** it asks for the rollback by run ID, taken from the runs that `generations` lists

#### Scenario: The parts belong to different setups

- **WHEN** the newest apps to undo and the newest settings to undo belong to different runs
- **THEN** the newer setup is the undo on screen
- **AND** the GUI names the older setup beside it and shows its undo only when the user asks for it

#### Scenario: Only an older setup has something left

- **WHEN** the newest setup is already undone, or has nothing that this host can undo, and an older one has
- **THEN** the GUI offers the older setup as an earlier setup, with its name and time

#### Scenario: The engine cannot use its restore records

- **WHEN** the engine refuses the revert, and the rollback holds app preferences back because of the restore records
- **THEN** the GUI shows the rollback's message, which names the folder and the ways out, and offers no undo of settings until a new look succeeds
- **AND** it still offers the packages that the rollback can remove

#### Scenario: The engine cannot read its restore records

- **WHEN** the engine refuses the revert for a reason other than `recovery_required`, such as `recovery_failed`
- **THEN** the GUI shows the engine's message, next step and cause at once, claims no interrupted restore and offers no undo of settings

#### Scenario: The newest restore has nothing to put back

- **WHEN** the revert preview names a restore and lists only items that it would skip or keep
- **THEN** the GUI names that setup, says that it has no settings of it to put back, and offers to go on
- **AND** only that click runs the revert, which marks the setup's settings as undone and changes no file, after a new preview still says the same
- **AND** the GUI then looks again, and an earlier setup's undo needs its own confirmation

#### Scenario: Some settings of the newest restore wait and the others need no undo

- **WHEN** the revert preview names a restore with items that it would skip or keep and at least one `pending` item, and with nothing that it would change
- **THEN** the GUI names each setting that waits, why, and the engine's next step, and does not say that the setup has nothing to put back
- **AND** when the engine advertises `--skip-pending`, the GUI offers to go on past that setup, and says that this changes no file and that the settings that wait can be undone later
- **AND** the GUI then looks again and offers an earlier setup beside the settings that still wait

#### Scenario: Apps stand behind a change that no run undo takes back

- **WHEN** the newest run that is not undone only activated Home Manager, or only changed packages without adding one, and the engine refuses its rollback
- **THEN** the GUI says that this app cannot undo that change, with the engine's words and the terminal commands that go back
- **AND** it says that the apps of earlier setups stay only when the engine's records leave such a setup open; a later `rollback --to` that took its packages back closes it
- **AND** it does not ask the engine for the older runs

#### Scenario: The engine refuses every recorded run

- **WHEN** the engine answers for each run that no record calls undone that it has nothing to undo
- **THEN** the GUI shows the engine's words, not a bare "nothing to undo"

#### Scenario: A restore was interrupted

- **WHEN** the engine refuses the revert preview with the reason `recovery_required`
- **THEN** the GUI shows the engine's message, offers Undo as a try to finish that restore, and says that the undo then goes on to a setup that it cannot name yet
- **AND** when that try fails, it shows the engine's reason and next step, and promises nothing until the engine no longer asks for recovery
- **AND** each offer to try again says too that the undo can go on to the newest finished setup, and the result names that setup
- **AND** the result says that something was put back only for the items that the answer reports as reverted, and gives their count without an owner when the undo went on to a setup, because no item says whose it is
- **AND** when the answer reports none as reverted, it is headlined as nothing undone, and says that no setting was put back and names what was kept
- **AND** it says that the interrupted restore is finished only when the revert succeeded and no setting waits
- **AND** a setup's own card sends the user to Undo changes, unless its own rollback finishes that restore or has named what holds it

#### Scenario: The check before a confirmed settings undo fails

- **WHEN** the new preview just before the live revert is refused, gets no answer or names another run
- **THEN** the GUI runs no revert, says that nothing was undone, and shows the engine's message and next step
- **AND** it says that the latest restore is another setup's only when the preview names another run

#### Scenario: The live settings undo itself is refused

- **WHEN** a live revert ends with an error
- **THEN** the GUI says that the undo did not finish, not that nothing was undone, because the revert can have changed something back before it stopped
- **AND** it shows the engine's message, which can name that, with the next step
- **AND** when the engine gives `target_changed_since_restore` as the reason, it says before that message that a settings file was edited after Endstate restored it
- **AND** when the error names a backup location, it says only where a copy of the files is, because the engine takes that copy before it changes a file

#### Scenario: One look fails and the other succeeds

- **WHEN** the engine lists no runs, or refuses one of the two previews
- **THEN** the GUI still offers what the other preview can undo, and shows beside it why the rest cannot be undone

#### Scenario: Another restore's settings wait

- **WHEN** the result of a revert lists waiting settings of a different run
- **THEN** the GUI offers no new undo of the run on screen, and names the setup of the waiting settings from the run that they name
- **AND** the title is about the run that the user asked to undo, so what waits of the other run does not make it "Partly undone"

#### Scenario: A confirmed undo is running

- **WHEN** the user confirmed an undo and its result is not here yet
- **THEN** the GUI keeps the undo on screen until the result arrives
