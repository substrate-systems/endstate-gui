## Purpose

Defines how a person updates apps from the screen "Manage this computer": choosing the apps, the list before the run, the run with the questions of the system, and the result for each app.

## ADDED Requirements

### Requirement: Updating shows only with an engine that can do it

The GUI SHALL show the buttons to update only when the engine reports `commands.install-updates`. Without it, Manage SHALL look as it does without this feature.

#### Scenario: An older engine

- **GIVEN** an engine that reports `scan` and `updates`, and not `install-updates`
- **WHEN** the person opens Manage
- **THEN** the screen shows the updates and no button to install one

### Requirement: A person chooses what to update

The screen SHALL offer to update all apps with an update, some of them, or one. Each button SHALL show how many apps it updates. An app that stays on its version SHALL NOT be offered. An app without an update SHALL NOT be offered for picking. When a new look takes an update away, the app SHALL NOT count as picked any more.

#### Scenario: All apps

- **GIVEN** an answer of `updates` with a `count` of 12
- **WHEN** the screen shows it
- **THEN** the button says "Update 12 apps"

#### Scenario: Some apps

- **WHEN** the person picks three apps
- **THEN** the heading says "3 apps picked" and the button says "Update 3 apps"

#### Scenario: Leave the picking

- **GIVEN** a person who picks apps
- **WHEN** they press Escape
- **THEN** nothing is picked, and the screen is as before

### Requirement: An update that nobody can start is named

An update with a `reason` in the answer of `updates` SHALL have no button, no tick and no place in the number of updates. The app SHALL say why: for `new_version_unknown`, that Endstate could not read the new version. A `reason` that the GUI does not know SHALL get a general sentence. The button for all updates SHALL have a line beside it with the apps that it leaves out. The line SHALL name up to three apps for each reason, and a button in it SHALL open the names of all of them.

#### Scenario: One update without a known version

- **GIVEN** an answer of `updates` with three updates, one of them with the `reason` `new_version_unknown`
- **WHEN** the screen shows it
- **THEN** the button says "Update 2 apps"
- **AND** the line beside it names the third app and says that Endstate could not read the new version

#### Scenario: Five updates without a known version

- **GIVEN** an answer of `updates` with five updates that have the same `reason`
- **WHEN** the person presses "and 2 more" in the line
- **THEN** a list has the names of all five apps

#### Scenario: No other update

- **GIVEN** an answer of `updates` whose only update has a `reason`
- **WHEN** the screen shows it
- **THEN** the title says that 1 app cannot be updated now, and not that there are no updates

### Requirement: The person sees what will happen before the run

A press on an update button SHALL run `install-updates` with `--dry-run`, and SHALL show the answer: the apps that will be updated with both versions, and the apps that stay as they are with the reason. An app with the status `present` SHALL be up to date, and not among those that stay. It SHALL say how often the system asks for a yes, with "usually" when a question can stay away. It SHALL say "asks" of an app only when its window is certain.

#### Scenario: Questions that may stay away

- **GIVEN** a dry run with two entries in `permission.asks`, one of them with `certain` `false`
- **WHEN** the list opens
- **THEN** it says that Windows usually asks 2 times

#### Scenario: An open app

- **GIVEN** a dry run in which one app is `skipped` with `app_open`
- **WHEN** the list opens
- **THEN** the app is among those that stay as they are, with the message of the engine
- **AND** the person can check again after closing it

#### Scenario: An app that can be open

- **GIVEN** a dry run that will update an app, and whose `message` says that Endstate cannot tell whether the app is open
- **WHEN** the list opens
- **THEN** the app shows this message, because an installer can close an open app

#### Scenario: An app that waits for a restart

- **GIVEN** a dry run in which one app is `failed` with `reboot_required`
- **WHEN** the list opens
- **THEN** the app is among those that stay as they are, with the message of the engine
- **AND** no button checks it again, because only a restart helps

#### Scenario: Leave before the list opens

- **GIVEN** a dry run that has not ended
- **WHEN** the person presses Escape and then updates another app
- **THEN** the list opens for the other app only

#### Scenario: Nothing can be updated

- **WHEN** no app of the dry run has the status `to_update`
- **THEN** the list says so and has no button to update

### Requirement: The run takes only what the list shows

Nothing SHALL be updated before the person presses the button of this list, and then only the apps with the status `to_update`. The file for `--from` SHALL hold the rows of the last answer of `updates` as the engine sent them.

#### Scenario: Some apps stay

- **GIVEN** a list with two apps that will be updated and one that stays
- **WHEN** the person presses "Update now"
- **THEN** the run gets the rows of the two apps only

### Requirement: The run shows where it is

While apps are updated, the screen SHALL say how many are left and which app is being updated. It SHALL mark the state of each app of the run, and not by colour alone. An app whose update ended SHALL be "Done", because no event says whether a restart is due. The chosen view SHALL stay. The run SHALL go on when the person leaves the screen, and the start screen SHALL say that apps are being updated.

#### Scenario: Leave and come back

- **GIVEN** a run
- **WHEN** the person goes to the start screen and comes back
- **THEN** the screen shows the same run, and no second one started

#### Scenario: An event with a word that the GUI does not know

- **WHEN** the engine ends an app with a `status` that the GUI does not know
- **THEN** the number of apps that are left goes down, and no line names this app as the one that is updated
- **AND** the app has no result yet, and is not called updated or not updated

### Requirement: A run makes the last look old

No look at the apps SHALL start during a run, and one SHALL start when it ends. Meanwhile the screen SHALL keep only the names and the icons of the apps from the look before. It SHALL NOT show a version, a change, a number of updates or the time of that look. The list SHALL have the apps of the run in one group and all others in a second one.

#### Scenario: A card during a run

- **WHEN** the person opens the card of an app during a run
- **THEN** it says how far the app is, or that it is not in this update
- **AND** it shows no version

#### Scenario: The number on the door

- **WHEN** a run starts
- **THEN** the door loses the number of updates that it had

### Requirement: A question of the system is named

When the engine sends `waiting` with `for` `permission`, the screen SHALL name the app that is updated and say that the system may ask for a yes. This SHALL stand until the app ends or the next app begins, because the window can open after the work on the app began. The engine sends no event for the answer of the person, so the screen SHALL NOT say that it waits for one or that the app needs one. The screen SHALL NOT draw a window of the system.

#### Scenario: Before and after the yes

- **GIVEN** a question about an app
- **WHEN** the person says yes in the window of the system and the installer goes on
- **THEN** the line below the apps still holds: the app is updated, and the system may ask

#### Scenario: The work begins before the window opens

- **GIVEN** a question about an app
- **WHEN** the engine sends the status `updating` for this app
- **THEN** the question stays

### Requirement: An installer that does not end is named

When the engine says that an installer has run for a long time, the screen SHALL name the app and the time when its installer started. It SHALL say so in one sentence during the run, after the error `INSTALLER_RUNNING` of any command, and on the overview when no look is possible. The record of a run SHALL say it in the past tense.

#### Scenario: Another installer still runs

- **WHEN** the dry run fails with `INSTALLER_RUNNING`
- **THEN** the screen says "Nothing was updated", names the app and the time, and offers to try again

#### Scenario: The overview cannot read the apps

- **WHEN** `scan` fails with `INSTALLER_RUNNING`
- **THEN** the line below the title has the same sentence, with the app and the time

### Requirement: The sentence about an installer names what can wait for the person

The sentence SHALL name the window of Windows that asks for a yes and the window of the installer, because the installer can wait for either. For a package manager without such windows it SHALL NOT speak of one.

#### Scenario: An app of Flatpak

- **WHEN** the update of an app of Flatpak takes long
- **THEN** the sentence names the app and the time, and no window

### Requirement: A wait names what it waits for

When the event `waiting` for `package-managers` names an app, the screen SHALL say that it waits for the update of this app, and since when. Without an app it SHALL say that it waits for another run of Endstate.

#### Scenario: Another run updates an app

- **GIVEN** a look that gets the event `waiting` with one item and `since`
- **WHEN** the wait goes on
- **THEN** the screen says "Waiting for the update of “Example Paint”, running since 13:57"

### Requirement: The run can be stopped between two apps

The button "Stop" SHALL create the file that was given with `--stop-file`. The screen SHALL then say that it stops after this app, or before the next one while no app is updated. When the file cannot be written, the screen SHALL say so and SHALL try again until the run ends. When the person stops before the engine knows of the run, no app SHALL start. The apps that did not start SHALL show as not started, and the person SHALL be able to update them.

#### Scenario: Stop during the first of three apps

- **WHEN** the person presses "Stop" while the first app is updated
- **THEN** the result has one updated app and two that did not start

#### Scenario: The stop does not reach the engine

- **GIVEN** a run whose file for the stop cannot be written
- **WHEN** the person presses "Stop"
- **THEN** the screen says that Endstate could not stop the update yet and tries again
- **AND** the run stops before the next app once the file is there

### Requirement: The result is a record of the run

The result SHALL come from the answers of the engine to this run and to its repeats, and from nothing else. Its sentences SHALL be in the past tense. No later look, no other program and no save SHALL change them. How the computer is now, SHALL stand only in the overview.

#### Scenario: Another program updates an app while the result is open

- **GIVEN** a result that says "Updated to 2.0" for an app
- **WHEN** another program installs version 3.0 of the app, and Manage looks again
- **THEN** the result still says "Updated to 2.0"

#### Scenario: Somebody saves while the result is open

- **GIVEN** a result that says "The new version was not saved"
- **WHEN** a new save of this computer is made
- **THEN** the result does not change

### Requirement: The result names each app

The result SHALL say how many apps the run updated, and SHALL name each app that it did not update, with the reason. For an app that the answer does not have, it SHALL use the last event. An app without an answer, and one with a `status` that the GUI does not know, SHALL be "Not known". A no, a window of the system that was closed and one without an answer in time are the same `reason`, so the words SHALL fit all three.

#### Scenario: One no among three apps

- **GIVEN** an answer with two apps `updated` and one `skipped` with `cancelled_by_user`
- **WHEN** the result opens
- **THEN** it says that 2 apps are updated, and names the third one under "Did not get your yes"

#### Scenario: No answer

- **WHEN** the run ends without an answer that the GUI can read
- **THEN** the title says "The update ended without a clear result"
- **AND** an app that got a no is still under "Did not get your yes"
- **AND** an app whose last event is `updated` counts as updated, or as one that needed a restart when the event has `rebootRequired`

### Requirement: "Updated" is only a new version that was there

An app SHALL count as updated only when the engine says `updated` and the update did not need a restart. An app with `rebootRequired` SHALL have a group and a number of its own, and SHALL say that the restart of the computer was still to come. The result SHALL NOT say that the save has this version.

#### Scenario: One of three updates needs a restart

- **GIVEN** an answer with three apps `updated`, one of them with `rebootRequired`
- **WHEN** the result opens
- **THEN** the title says "2 apps updated", and the line below it says to restart the computer to finish 1 update
- **AND** the third app is under "Needed a restart"

### Requirement: Each sentence about an app follows from a word of the engine

What the result says about an app SHALL follow from `status`, `reason`, `rebootRequired` and `newVersionPresent` alone. The GUI SHALL show the versions as they came and SHALL NOT compare them, because one version can have two texts. An app with a word that the GUI does not know SHALL get a careful sentence and no claim. A test SHALL hold every pair of `status` and `reason` of the contract to this, also when only the event arrived.

#### Scenario: One version with two texts

- **GIVEN** an app that is `failed` with `update_failed` and `canRetry`, with `version` 1.4 and `installedVersion` 1.4.0
- **WHEN** the result opens
- **THEN** it is under "Not updated", with "The update did not work" and the button "Try again"

### Requirement: A closed installer is no missing yes

An app with the `reason` `installer_closed` SHALL be under "Not updated", with "Its installer was closed or stopped", the version that was still there, and the button "Try again" when it has `canRetry`. The words SHALL NOT speak of a yes. Only `cancelled_by_user` means that a window asked and got no yes. `closed_or_not_allowed` means one of the two, and its words SHALL name both.

#### Scenario: Somebody closes an installer that needed no permission

- **GIVEN** an app with `installer_closed` and `installedVersion` 2.5
- **WHEN** the result opens
- **THEN** the app is under "Not updated", with "Its installer was closed or stopped. The app was still on version 2.5"
- **AND** nothing says that the yes was missing

#### Scenario: Winget does not say what happened

- **GIVEN** an app with `closed_or_not_allowed` and `installedVersion` 2.5
- **WHEN** the result opens
- **THEN** it says "Its installer was closed, or permission was not given. The app was still on version 2.5"
- **AND** the button is "Try again" and not "Ask again"

#### Scenario: Only the event arrived

- **GIVEN** a run without an answer, and an event with `installer_closed` for the app
- **WHEN** the result opens
- **THEN** it says "Its installer was closed or stopped", and names no version

### Requirement: A new version that was there is no plain failure

An app with `newVersionPresent` SHALL be under "Not known", whatever its `reason` is, with the version that was there. The words SHALL name an error, and ask the person to check the app, only for the `status` `failed`. The app SHALL NOT count as updated.

#### Scenario: The installer reports an error and did its work

- **GIVEN** an app that is `failed` with `update_failed` and `newVersionPresent`, with `installedVersion` 2.6.0
- **WHEN** the result opens
- **THEN** it says "Its update reported an error, and version 2.6.0 was there. Check that the app works"
- **AND** the title does not say that no app was updated

#### Scenario: Another installer brought the new version

- **GIVEN** an app that is `failed` with `installer_busy` and `newVersionPresent`, with `installedVersion` 2.0
- **WHEN** the result opens
- **THEN** it is under "Not known", with "Its update reported an error, and version 2.0 was there. Check that the app works"

### Requirement: The result names what changed along with the apps

A package manager can update other apps than those of the list. The result SHALL show the apps of `alsoChanged` in a group of their own, "Also new in your save", with both versions. The group SHALL be closed at first when it has more than 3 apps, and a press SHALL open it. These apps SHALL NOT count as updated.

#### Scenario: A library comes along

- **GIVEN** an answer with one app `updated` and one app in `alsoChanged`
- **WHEN** the result opens
- **THEN** the title says "1 app updated"
- **AND** the group "Also new in your save" names the other app with both versions

### Requirement: An app stands in one group of the result

An app that the list has already SHALL stay in its place, and SHALL NOT be among the apps of `alsoChanged` too. Its new version then counts as saved, and its row SHALL say which version was saved when that is not the one in the row.

#### Scenario: A repeat saves what the first run could not save

- **GIVEN** a result with an app whose new version was not saved, and an app without a yes
- **WHEN** the person presses "Ask again", and `alsoChanged` of the new answer has the first app
- **THEN** the result says that the new versions were saved, and names each app once

#### Scenario: A repeat saves a later version

- **GIVEN** a result that says "Updated to 2.0" of an app whose version was not saved
- **WHEN** another program updates the app to 2.1, and `alsoChanged` of a repeat has it with `to` 2.1
- **THEN** its row says "Updated to 2.0. Version 2.1 was saved"

### Requirement: The engine says which restarts are due

The GUI SHALL take the restarts that are due from `restartDue` of the newest `scan`, and SHALL NOT keep a memory of its own. Without that field it SHALL say nothing about a restart, because an older engine or one that cannot read its record does not know it. An app of `restartDue` that the scan does not list SHALL be on the screen with its name.

#### Scenario: Endstate was closed after the update

- **GIVEN** an update that needs a restart, and a GUI that was closed and opened again
- **WHEN** the person opens Manage before the restart
- **THEN** the title says to restart the computer to finish 1 update

#### Scenario: After the restart

- **WHEN** `restartDue` is empty
- **THEN** no words speak of a restart

### Requirement: An app that waits for a restart cannot be updated

The engine starts no update of an app that waits for a restart. Such an app SHALL have no tick, no button "Update this app" and no part in the button for all updates, and SHALL NOT count as an app that can be updated. Its row SHALL say that it needs a restart. A newer version that its source offers SHALL only be shown: "Version 3.0 waits for a restart of the computer".

#### Scenario: A newer version comes before the restart

- **GIVEN** version 2.0 of an app, which works after a restart
- **WHEN** a look finds version 3.0 of the app
- **THEN** the card of the app says "Version 3.0 waits for a restart of the computer"
- **AND** no button updates it

### Requirement: A restart that may be over

A row of `restartDue` with `start_time_unknown` can be over already, and the engine updates its app. The screen SHALL say "A restart may still be needed" for it, and "may need a restart" at the app. The app SHALL keep its place, its offer and its button.

#### Scenario: The start time of the computer cannot be read

- **GIVEN** a row of `restartDue` with `start_time_unknown`, and an offer for the same app
- **WHEN** the look ends
- **THEN** the app can be updated, and its card says "A restart may still be needed"
- **AND** no words tell the person to restart the computer

### Requirement: Nothing is "up to date" while a restart is due

While a restart is due, or may be due, the overview SHALL NOT say that everything is up to date, that there is nothing to update or that nothing changed. The result of a run SHALL NOT speak of a restart that this run did not cause.

#### Scenario: The next run

- **GIVEN** a restart that is due for one app
- **WHEN** another run updates 2 other apps
- **THEN** the result says that 2 apps are updated, and nothing about a restart
- **AND** the overview behind it says to restart the computer to finish 1 update

### Requirement: An update that was cut off is named

When `scan` has `interrupted`, the overview SHALL say in one line that the update of this app was interrupted, with its name, and to check that the app works. A button SHALL hide the line. It SHALL stay hidden for the same `source`, `ref` and `since`, also after the GUI was closed. The line SHALL be absent during a run, in its list and in its result.

#### Scenario: The computer switched off during an update

- **GIVEN** a scan with `interrupted` for the app "Example Paint"
- **WHEN** Manage opens
- **THEN** it says "The update of “Example Paint” was interrupted. Check that the app works."

#### Scenario: Another update is cut off later

- **GIVEN** a line that the person hid
- **WHEN** a later scan has `interrupted` for the same app with another `since`
- **THEN** the line is there again

### Requirement: The start screen says a restart that is due

The door of Manage SHALL say in a few words what the last look of this session knows about a restart. These words SHALL stand in the place of the number of updates. While apps are updated, the door SHALL say that instead, because nobody should restart the computer then. The number of updates SHALL NOT count an update that waits for a restart.

#### Scenario: Back at the start screen

- **GIVEN** an update that needs a restart, and a look after it
- **WHEN** the person goes back to the start screen
- **THEN** the door of Manage says "Restart to finish 1 update", and shows no number

#### Scenario: The update that waits is still offered

- **GIVEN** 7 updates, and one of them now waits for a restart while its package manager still offers it
- **WHEN** Endstate starts again and shows the start screen
- **THEN** the door of Manage says that 6 apps can be updated

### Requirement: The words about the save are about the list below them

The word about the save of each app SHALL come from `inSave` of its row: the save has its new version, or it does not. Without this field nobody knows it. An app without a row in the answer SHALL keep no word of the preview or of an earlier run. A repeat SHALL replace only the apps that it repeated. Leaving the screen during a run SHALL change none of these words.

#### Scenario: The save of a repeat fails

- **GIVEN** a result with 2 updated apps with `inSave` `true`, and one app without a yes
- **WHEN** the person presses "Ask again" and leaves, the update works, and its row has `inSave` `false`
- **THEN** the result says "Some new versions were not saved", and names the app with "This version was not saved"

#### Scenario: Another run

- **GIVEN** a run whose new versions are in the save, and whose result the person closed
- **WHEN** the next run updates another app, and its save fails
- **THEN** the result says "The new version was not saved"

### Requirement: One line sums up the words about the save

The line about the save SHALL follow the apps with a new version in the list, and SHALL be absent without one. It SHALL say all of them, some, none, or that this was not clear. A version that waits for a restart SHALL NOT count. When a save failed, the line SHALL say why, in words for each `save.reason`.

#### Scenario: A result without a new version

- **WHEN** a run updates nothing
- **THEN** the result says nothing about the save

#### Scenario: The answer of a repeat gets lost

- **GIVEN** a result whose new versions are in the save
- **WHEN** a repeat ends without an answer
- **THEN** the result says "It was not clear whether all new versions were saved"

#### Scenario: The answer of a repeat gets lost after a save that failed

- **GIVEN** a result whose new version is not in the save, with the reason `write_failed`
- **WHEN** a repeat updates another app and ends without an answer
- **THEN** the result says "Some new versions were not saved", and names no reason, because nobody knows one for the save of the repeat

#### Scenario: Endstate could not write the save

- **GIVEN** an answer with `save.status` `failed` and the reason `write_failed`
- **WHEN** the result opens
- **THEN** it says "The new version was not saved, because Endstate could not finish its copy of the save"

### Requirement: A save by hand is offered where it helps

The result SHALL have the button "Save this computer" when a new version is not in the save because there was no save, because the save failed, or for a reason that nobody knows. It SHALL NOT have it when the engine saved and left the app out: the person did that, or the app is new since the save. It SHALL NOT have it for saves of a newer Endstate, which this one cannot write.

#### Scenario: An app that the person left out

- **GIVEN** an answer with `save.status` `nothing_to_save`, and an updated app with `inSave` `false`
- **WHEN** the result opens
- **THEN** it says that the new version was not saved, and has no button to save

### Requirement: Numbers are numbers of apps

Two rows for one app SHALL count as one app: in the title, on the buttons, at the groups and on the start screen. The GUI SHALL send the app to the engine once, because the engine refuses a list that has an app twice.

#### Scenario: Two installations of one app

- **GIVEN** an app that the scan lists twice, and an update for it
- **WHEN** the person opens Manage
- **THEN** the title says "1 app can be updated", and the button says "Update 1 app"

### Requirement: A preview that saw another computer leads to a new look

When a preview finds that an app has its new version already, or is no longer as the look found it, the numbers of that look are wrong. The GUI SHALL look again when the person goes back to the apps.

#### Scenario: Something else updated the app

- **GIVEN** a preview that says "Up to date already" for an app
- **WHEN** the person presses "Back to your apps"
- **THEN** the GUI looks again

### Requirement: A table holds the sentences about a save, a restart or a number

`docs/ux-language.md` SHALL have a table with the sentences that Manage and its door say about a save, a restart or a number, and with the state in which each is true. The table SHALL say which computers and which screens it covers, and which sentences it does not have. A test SHALL walk through the screens in generated states of these computers, and SHALL fail for a sentence that the table does not have, for one that is not true, and for one that the walk never reaches.

#### Scenario: A new sentence without a row

- **WHEN** the screen says a sentence with a number, and the table does not have it
- **THEN** the test fails and names the sentence

### Requirement: The walks let other programs work

In the walks of that test, other programs SHALL update, install and remove apps at any time, also during a run and while its result is open. A part of the walks SHALL have "Keep it up to date" switched on.

#### Scenario: A sentence that a later look makes false

- **GIVEN** a result that speaks of the version that an app has now
- **WHEN** another program updates the app, and Manage looks again
- **THEN** the test fails and names the sentence

### Requirement: Each reason has its own words

Before a run, the screen SHALL show the `message` of the engine for each app that has one. After it, the sentence of the engine can be over, so each `reason` of the contract SHALL have words of its own in the past tense. For a `reason` that the GUI does not know, the result SHALL show the `message`. Without a known reason and without a message, the screen SHALL say only that Endstate gave no reason. `already_current` SHALL be "Up to date already" and no failure.

#### Scenario: A new word of the engine

- **WHEN** an app is `failed` with a `reason` that the GUI does not know and without a `message`
- **THEN** it is under "Not updated", with "Endstate gave no reason"

#### Scenario: A reason that can be over

- **GIVEN** an app that was open when its turn came, and the `message` "Example Notes is open. Close it and try again."
- **WHEN** the result opens
- **THEN** it says "The app was open. Close it and try again"

### Requirement: A person can repeat what did not work

The result SHALL offer to repeat the apps with `canRetry`, with a new file that has only the rows of these apps. It SHALL NOT offer it for `reboot_required`, because a restart also ends the GUI. After a no, the button SHALL be "Ask again" and SHALL ask only about the apps that got a no. The result SHALL then have the new answer for these apps and the old one for the others. No app SHALL be repeated without a press of the person, and none without `canRetry`.

#### Scenario: Ask again

- **GIVEN** a result with two updated apps and one that got a no
- **WHEN** the person presses "Ask again" and the app is updated
- **THEN** the result says that 3 apps are updated
