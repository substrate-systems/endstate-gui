## ADDED Requirements

### Requirement: The screen says only what is known of a save

One function SHALL take the look and the choices, and give every piece of a save: each app, the files of each settings module, and each single preference. For each piece it SHALL say if the person wants it, if the file has it (yes, no with the reason, or not known), and which rows bring it. The tiles, the card, the lines, the counts, the receipt and the list for `--exclude` SHALL come from this table and from nothing else.

#### Scenario: Before the save and after it
- **WHEN** the screen shows a thing as in the save, or as left out
- **THEN** the file has it, or does not have it, and what the screen cannot know it says as not known

#### Scenario: An app that stays keeps a preference of an app that leaves
- **WHEN** an app has `keepsSettingIds`
- **THEN** it brings these preferences too, and they stay in the save with it

#### Scenario: A preference is saved and the files of the app are not
- **WHEN** an app has `settingIds` and its module has the reason `not_readable`
- **THEN** the screen says that its settings are saved in part, and why

#### Scenario: A place could not be read
- **WHEN** a source in `discovery.sources` has the state `failed`, or a warning such as `capture_source_unavailable` names a source
- **THEN** the screen and the receipt name the place, say that things from there can be missing, and offer to look again
- **AND** the receipt does not say "Saved" in full

#### Scenario: A list or a catalogue could not be read
- **WHEN** a warning of the answer or of its discovery says so, such as `package_catalog_unavailable` or `home_manager_registry_unavailable`
- **THEN** the screen and the receipt say it as for a source that failed

#### Scenario: A warning that this version does not know
- **WHEN** an answer has a warning whose code is not in a list of the function
- **THEN** the screen and the receipt say that it is not known if the save has everything, with the words of the engine
- **AND** only a code in the list of harmless codes is silent

#### Scenario: A package manager is not installed
- **WHEN** the answer has `optional_driver_unavailable`
- **THEN** a note says that the package manager is not on this computer, and the receipt still says "Saved"

#### Scenario: A warning about the settings of one module
- **WHEN** a warning with a `moduleId`, such as `settings_not_saved` or `setting_unreadable`, says that settings are not in the save
- **THEN** the app or the group of settings says it with a reason in plain words, and the receipt counts it as missing
- **AND** no note says it a second time

#### Scenario: An app that no part of the answer places
- **WHEN** `discovery.unresolved` holds an app without a `package` that is neither in `appsIncluded` nor covered by a package count
- **THEN** a note names it and says that it is not known if it is in the file

#### Scenario: The answer says nothing of settings
- **WHEN** an app names a module that has no row in `configModules`, no preference and no warning
- **THEN** the screen says that it is not known if these settings are in the save, and shows no tick

### Requirement: What the table cannot place is not known

What the engine reports and the table cannot place SHALL show as not known. An answer without a `reason` SHALL give no loss.

#### Scenario: Something that no list of the screen has
- **WHEN** an answer names a thing that the screen cannot put at an app or at settings
- **THEN** the screen says that it is not known if the save has everything, and shows no tick

### Requirement: Save needs an engine that says how to find an app again

Before the first look, the screen SHALL check `features.captureNames` in the engine's capabilities. Each answer SHALL have `appsIncluded`, `modulesWithoutApp`, and `excludeId`, `names` and `moduleIds` at each app. All other fields MAY be absent. The app SHALL hand the whole answer to the screen, and not a list of fields.

#### Scenario: The engine is too old
- **WHEN** the capabilities do not have `features.captureNames`
- **THEN** no capture starts, and the screen says what to update: Endstate, or the engine that the person chose in Settings

#### Scenario: A part of the answer is absent
- **WHEN** an answer does not have one of the fields that the screen needs
- **THEN** the screen names the field, offers no save, and does not take the absence for "nothing is missing"

### Requirement: Save looks for the apps when it opens

The Save screen SHALL start one capture when a person opens it, and SHALL start no second one while that capture runs or while its result is on the screen. Leaving the screen during a scan SHALL NOT stop it. "Look again" SHALL start a new one on request.

#### Scenario: The person opens Save
- **WHEN** the person opens Save and no result is held
- **THEN** one capture starts without another press
- **AND** the apps appear in the tray as the engine reports them

#### Scenario: The person leaves and comes back
- **GIVEN** a scan is running
- **WHEN** the person goes back to the start screen and opens Save again
- **THEN** the same scan is shown and no second capture starts

#### Scenario: A number is not known yet
- **WHEN** the scan runs and the engine has named no app yet
- **THEN** the board shows no count, and never 0

#### Scenario: The engine names the apps
- **WHEN** the scan runs and the engine has named 12 apps
- **THEN** the board shows "12 found", or "12 found again" when it shows the apps of the last look
- **AND** a count that only the answer holds, such as the settings, comes with the answer

### Requirement: Every app of the save is on the screen

The screen SHALL show one tile for each app in `appsIncluded`, one for each group of settings that the engine names no app for, and a count for the packages of each package manager. Two tiles SHALL NOT have the same words: apps with one name also show their package manager, or their package when that manager has both. The heading SHALL give the number of apps that Save would write now. The counts below the tray SHALL filter it, and the search SHALL match names and package names.

#### Scenario: Several hundred apps
- **WHEN** more apps are found than fit
- **THEN** the tray scrolls, and a button "More below" leads on by pointer and by keyboard

#### Scenario: Two packages of one manager have one name
- **WHEN** a package manager has two packages with the same name
- **THEN** each tile, line and list shows the package beside the name

#### Scenario: A search finds only an app further down
- **WHEN** no app that the search or the filter lets through is in sight
- **THEN** the tray moves to the first of them

#### Scenario: No app is found
- **WHEN** the answer holds no app, no settings and no packages
- **THEN** the title says "No apps found", the line below it says what could not be read and that nothing on this computer has changed, and the only button is "Look again"

#### Scenario: Only packages are found
- **WHEN** the answer holds packages and no app
- **THEN** the heading names the packages, and no text says "0 apps"

### Requirement: The engine says whose settings they are

The screen SHALL give settings to an app only when the engine names them for it: in `appsIncluded[].moduleIds`. All others SHALL show as "Settings of" and their name, also when they could not be saved, and never as an app that is missing. Settings with the reason `required_file_missing` and without an app SHALL NOT show, because that app is not on the computer.

#### Scenario: Settings that the engine names no app for
- **WHEN** a module names no package of an app in the answer
- **THEN** its settings show under their own name, and their card says that the app is not known

#### Scenario: Only a preference of a module is saved
- **WHEN** `moduleIds` or `modulesWithoutApp` names a module without a row in `configModules`
- **THEN** its settings show under their app or on their own, and can be left out

#### Scenario: Settings of the system could not be read
- **WHEN** a Windows or desktop module has the reason `not_readable`
- **THEN** it counts as something that is missing, and the receipt names it

### Requirement: A card says what is saved of an app

Opening an app SHALL show a card beside its tile with its name, the package that is on this computer and its package manager, and what is saved of its settings. When settings are missing or only partly saved, the card SHALL say why in plain words from the engine's `reason`. When the engine marks settings with `byHand`, the card SHALL say that the person puts them back by hand. A reason that the screen does not know SHALL give a general sentence.

#### Scenario: Settings could not be read
- **WHEN** the module of an app has the reason `not_readable`
- **THEN** the card says that the settings are there and could not be read

#### Scenario: Nothing is known about settings
- **WHEN** the engine names no module for the app
- **THEN** the card says that its settings are not in the save, or that they are not known while there are settings without an app

#### Scenario: Settings are missing for two reasons
- **WHEN** the modules of an app have different reasons
- **THEN** the card and the receipt give each of them

#### Scenario: A long name
- **WHEN** a name does not fit on its tile
- **THEN** the card shows it in full

### Requirement: The card of a left-out thing says what is left out

The card of a thing that is left out SHALL say what is left out of the save. It SHALL NOT say "Saved".

#### Scenario: The app is left out
- **WHEN** the person opens the card of an app or of settings that are left out
- **THEN** the card says what is left out, or with which app in the save these settings are saved

### Requirement: A card names the place where the app was found

"Found by" SHALL name the package managers in the `names` of the app, and not only the one that the save gets it from. The card SHALL show the `warnings` of the module.

#### Scenario: A package of the distribution that the save gets from Nix
- **WHEN** the `names` of an app hold a Debian package and its `source` is `nix`
- **THEN** the card says that apt has it

### Requirement: An app looks like itself when the engine knows it

The screen SHALL show the `icon` that the engine sends for an app when it is a PNG data address, and else the first letters of its name. The card SHALL show its `maker` and `version` when the engine sends them.

#### Scenario: No icon, or one that cannot be drawn
- **WHEN** the engine sends no icon, sends something else than a PNG data address, or the picture does not load
- **THEN** the tile shows the letters

### Requirement: No log holds an icon

The app SHALL leave the bytes of icons out of the log and the diagnostics of a run, and out of the debug files of a development build. All other text SHALL stay as it is.

#### Scenario: A save with many icons
- **WHEN** the app writes the log of a run whose answer has icons
- **THEN** the log has a short word in place of each icon, and what came after the icons is still there

### Requirement: A person can leave things out

The screen SHALL offer to leave out an app, the settings of an app, a settings module, and all of a group. Everything SHALL start in the save. Settings that the look could not read SHALL have no switch, unless they are left out already. Save SHALL be off when nothing is in the save.

#### Scenario: The id for the option
- **WHEN** an app is left out
- **THEN** the engine gets its `excludeId` back as it is

#### Scenario: Left-out settings cannot be read now
- **WHEN** a group of settings is left out and this look could not read it
- **THEN** it keeps its switch, so that the choice can be taken back

#### Scenario: An app is left out
- **WHEN** the person switches "Save this app" off
- **THEN** the tile fades, the counts change, and "left out" counts it
- **AND** the choice can be taken back in the same place

### Requirement: Settings have one switch, whatever apps have them

A group of settings SHALL have one choice, kept with the group and not with an app. The group SHALL be in the file when the person did not switch it off and at least one app that has it is saved, or when it stands alone. Every card of a saved app that has the group SHALL show this one switch, and SHALL name the other apps that it counts for. Leaving out an app SHALL NOT change the choice of a group.

#### Scenario: Two apps share settings
- **WHEN** two apps in the save have the same group of settings
- **THEN** each card says it before a press: "Shared with Example Suite: the switch counts for both"
- **AND** switching it off on one card switches it off on the other, and the engine gets the id of the module

#### Scenario: One of the two apps is left out
- **WHEN** the person leaves out one app, and the other one is in the save
- **THEN** the settings stay in the save, the card of the other app still has the switch, and the card of the left-out app says "Saved with" and the name of the other one

#### Scenario: The only preference of a group leaves with its app
- **WHEN** one of two apps with the same group brings its only preference, and the person leaves out this app
- **THEN** before the press, the card of the other app has the switch too, although this app brings nothing of the group itself
- **AND** after the press it says "Left out with" and the name of the app that brought it, and has no switch, because the save has nothing of the group
- **AND** the receipt says that the preference is not in the file, and does not say that this is not known

#### Scenario: Only some of the settings are shared
- **WHEN** an app shares one of its groups and has another one alone
- **THEN** its card says "Some are shared with", and the other groups keep their own choice

#### Scenario: A new app has settings that are switched off
- **WHEN** the next look has a new app with a group that the person switched off
- **THEN** the switch on its card is off

### Requirement: The file leaves out exactly what the screen shows as left out

At the press on Save, the list for `--exclude` SHALL hold each left-out app that is in this look, and each settings module that is not in the save. A left-out thing that the look does not have SHALL NOT be sent.

#### Scenario: The save holds less than the scan found
- **GIVEN** something is left out
- **WHEN** the person saves
- **THEN** `capture` runs again with `--exclude` and the ids of what is left out, after the package manager had its rest
- **AND** the receipt shows the answer of that run

#### Scenario: Left-out settings of a module that a distribution package has too
- **WHEN** the person leaves out an app, and no row in the save wants its settings
- **THEN** the engine gets the id of the module too, so that no preference stays for a package that has no tile

#### Scenario: The computer changed in between
- **WHEN** the engine refuses an id of the choice
- **THEN** the screen says that the apps on the computer have changed and offers to look again
- **AND** nothing is written

### Requirement: The answer is compared with the screen before the file goes to its place

One function SHALL compare the answer that wrote the file with the table, piece by piece. A piece that should be out and is in SHALL be named. A wanted piece that the answer does not have, and a module with fewer files than in the look, SHALL be named as a loss. What the answer does not tell SHALL show as not known. The tick SHALL NOT show with any of these. No sentence after the save SHALL come from the forecast alone.

#### Scenario: The second answer does not have all that was kept
- **WHEN** an app, settings, a preference or packages that the person kept are not in the second answer
- **THEN** the receipt names each of them, and does not say "Saved" in full
- **AND** it does not call something wanted that the person left out
- **AND** it names another group of the same app that could not be read, with that reason

#### Scenario: A preference that could not be read is gone with its app
- **WHEN** a group had no files and a preference that could not be read, and the next look or the file has the app as two, without the group
- **THEN** the settings of the app are named as a loss, and there is no tick
- **AND** they are no loss when the preference can be read again, or when the same apps are here and the engine read that nothing is set

#### Scenario: Files are gone beside a preference that could not be read
- **WHEN** the look had the files of a group, and the next look or the file has none and could not read a preference of the group
- **THEN** the receipt says that some settings of the app were there, and that a preference could not be read
- **AND** when a later look has the group only with a left-out app, a line says that the files are gone

#### Scenario: An app comes back at the save, and its settings do not
- **WHEN** a wanted app was not in the look and is in the file, and its settings were left out with another app that has them
- **THEN** the receipt names these settings as a loss, and shows no tick

#### Scenario: The app is in the file as another one, and its preference is not
- **WHEN** a wanted app had a preference, and the file has the app as another one or as two, without that preference
- **THEN** the receipt names the preference as a loss, with "Some settings of Example Suite", and does not name the app as lost
- **AND** the look and the save use the same rule for a loss, whatever became of the app
- **AND** the reason says that it was there when Endstate looked, or that only an earlier look had it

#### Scenario: The distribution has fewer packages than at the look
- **WHEN** a count in `sourceInventoryCounts` is lower than in the look
- **THEN** the receipt gives both counts and says no more, because the answer does not name these packages

#### Scenario: A preference leaves with an app or moves to another one
- **WHEN** a preference of a module that stays belongs to a left-out app
- **THEN** the receipt says that it is still in the file only when the answer has it with another app, and names the engine's warning about it when it left

#### Scenario: Settings that were not readable at the look
- **WHEN** settings of a kept app could not be read at the look, and are in the file
- **THEN** the receipt shows them as saved

#### Scenario: The file has something that was left out
- **WHEN** the second answer has an app or settings that the person left out
- **THEN** the receipt says that they are still in the file

### Requirement: A choice belongs to an app or to a group of settings, and outlives a look

A choice SHALL belong to an app or to one group of settings, and never to the words on a tile. A look SHALL NOT change a choice. An app that is here as another one, or as two, SHALL keep its choice in each of them. The newest press SHALL win: when the person saves all that a left-out app became, this is their choice for that app too.

#### Scenario: The person saves what a left-out app became
- **WHEN** a left-out app is here as two, the person saves both, and a later look has the app again
- **THEN** the app is in the save
- **AND** when they saved only one of the two, the app stays left out and a line says it

#### Scenario: Look again
- **WHEN** the person looks again, also after a look that failed
- **THEN** the choices, the typed name and the place stay
- **AND** the screen names what was left out and is no longer on the computer

#### Scenario: Something left out goes away and comes back
- **WHEN** the screen said that a left-out app or left-out settings are no longer on this computer, and a later look has them again
- **THEN** they are left out

#### Scenario: Something that a left-out app was before is here beside it
- **WHEN** a left-out app had two ids over the looks, and a look has an app for each of them
- **THEN** both are left out, and a line names the one that is back

#### Scenario: A left-out app that was a part of a saved one stands alone again
- **WHEN** the last look had a left-out app as a part of a saved app, and this look has it by itself
- **THEN** it is left out, and a line says that it is back and stays left out, with a button that saves it

### Requirement: The screen says what a look changed for the file

The screen SHALL compare what the file would have had before a look with what it would have after it. For each thing that is only in the first, a line SHALL give the true reason. For each thing that is only in the second, a line SHALL say that it is in the save now, unless it is new on this computer or was wanted before. The reason SHALL come from what the engine says and from what the person did.

#### Scenario: A wanted thing is not in the new look
- **WHEN** the next look does not have an app, settings or a part of settings that the person wanted, also when every list was read
- **THEN** the screen says that Endstate found it before and does not find it now, with its settings when these are gone too
- **AND** it says that it is no longer on this computer when the look proves that for each thing that the line names
- **AND** the receipt lists it under "that Endstate found before", and does not say "Saved" in full

#### Scenario: The person accepts that a wanted thing is gone
- **WHEN** they press "That's right"
- **THEN** the line goes away, and what it named takes nothing from the next receipt
- **AND** settings that a tile names as not saved still show there and on the receipt
- **AND** without that press the line stays over later looks until the thing is back or left out

#### Scenario: A left-out thing is not in the new look
- **WHEN** its place could not be read, the engine saw it and could not place it, or a warning is not known
- **THEN** the choice waits, the engine gets no id for it, and the screen says that it is not known if the thing is still there
- **AND** a later look that has it shows it as left out
- **AND** the screen says that an app is no longer on this computer only when every place that was read before was read again, nothing else failed, and the answer does not have it
- **AND** it says so of settings only when their module has the reason `not_found` and the looks found no preference of it. The engine does not say for which app it reads a preference, so it never proves that one is gone
- **AND** one line speaks of all the settings that have one name, and no line has a name twice

#### Scenario: The person takes back a choice that waits
- **WHEN** they press "Save it if it comes back"
- **THEN** the choice is forgotten for what that line names, and for nothing else
- **AND** the thing counts as wanted and not found

#### Scenario: The settings of a left-out app are in the save now
- **WHEN** a person left out only an app, and the next look has its settings alone or with an app in the save
- **THEN** they are in the save, and a line says so: "Settings of Example Suite are in the save now. Before, they were left out with Example Calendar"
- **AND** "Leave them out" switches the group off. The line has no button when a part of the group was in the save before
- **AND** it says "Some settings" when the save had other settings of the app before

#### Scenario: Settings are here only with an app that the person left out
- **WHEN** settings were in the save, and the next look has them only with left-out apps
- **THEN** a line names these apps: "Example Editor from Winget is left out, so its settings are not in the file any more"
- **AND** it says "some of its settings" when others of its settings are still in the file
- **AND** "Save it" brings back the app, and its settings with it

#### Scenario: The engine does not name settings for a while
- **WHEN** the person switched settings off, and later looks do not have them or cannot read them
- **THEN** they are switched off when a look has them again

#### Scenario: A left-out app is a part of a saved one
- **WHEN** the person left out an app, and the next look has it as a part of another app that was there before and that is saved
- **THEN** the other app stays in the save, because a look changes no choice
- **AND** a line says "Example Suite 3 is in the save now, as a part of Example Suite. Before, you left it out", with "Leave both out"
- **AND** no line says that Endstate can't say if it is still on this computer

#### Scenario: Only some settings of an app are left out
- **WHEN** an app has more than one group of settings, and some of them are left out
- **THEN** the switch for its settings shows "some", and one press brings the rest
- **AND** the receipt says that some of its settings were left out

#### Scenario: Left-out settings could not be read
- **WHEN** the module of left-out settings comes back with a reason other than `not_found`
- **THEN** the settings stay left out, and the engine gets their id again

#### Scenario: Something that waits is back at the save
- **WHEN** the answer that would be saved has an app or settings that were left out and that the screen does not show
- **THEN** nothing is written, and the screen names them and offers to look again

### Requirement: An app is known again by its id or by one name

An app in a new look SHALL be the same app when its `excludeId` is the same. Otherwise it SHALL be the same when it shares a name in `names` with exactly one app of the looks since the screen opened, and was no app of its own in one of them. In every other case it SHALL be another app. Two apps of one look SHALL NOT become one, unless their `excludeId` is the same. `winget` and `msstore` SHALL count as one source.

#### Scenario: A left-out app has another package
- **WHEN** a list of a package manager fails, and the app comes back with another `excludeId` and with one of its `names`
- **THEN** it stays left out, and the engine gets the new id

#### Scenario: The words of a tile move to another app
- **WHEN** one of two apps with the same words is removed from this computer
- **THEN** the other one keeps its own choice, and the lines about the removed one name its package

#### Scenario: Two apps could be the known one
- **WHEN** an app without a known id shares a name with two known apps, or two such apps share a name with one
- **THEN** they are other apps
- **AND** when a known one was left out and is not here itself, each of them is left out, and the screen says so and offers to save them
- **AND** the same holds for one of them that only a later look shows
- **AND** when a wanted app is here only as apps that another choice leaves out, a line names these apps

### Requirement: Another system is no part of a save

The screen SHALL say nothing about an operating system that the person did not name, and SHALL NOT ask the engine about one. Set up SHALL say what an app does on the computer that it runs on.

#### Scenario: A save on Windows
- **WHEN** the look is finished, or a person opens the card of an app
- **THEN** no text names another operating system, and no `plan` runs

### Requirement: The person names the file and its place

The screen SHALL hold a name for the file and a place: the folder of Endstate, another folder, or the online backup when the engine supports it. It SHALL say when a name cannot be used. It SHALL ask before a file is replaced, and offer to keep both. One press SHALL give one file. The place SHALL NOT change without the person.

#### Scenario: The name is taken
- **WHEN** a file with this name is in the folder
- **THEN** nothing is written until the person chooses to replace it or to keep both
- **AND** the question says when the file was written last, if the system says it
- **AND** the focus is on "Keep both", which never writes over a file, and goes back to Save when the person cancels

#### Scenario: The folder does not answer
- **WHEN** the check for a taken name fails, or no number is free
- **THEN** nothing is written, and the screen says why

#### Scenario: The person signs out
- **GIVEN** the place is the online backup
- **WHEN** the person signs out
- **THEN** the place stays, the screen says that it is not ready, and Save cannot be pressed

#### Scenario: The online backup is not ready
- **WHEN** the person is not signed in, or the subscription is not active
- **THEN** the place says what is missing and leads to the page of the backup
- **AND** it cannot be chosen as the place

#### Scenario: Something is left out and the place is the online backup
- **WHEN** the person left something out
- **THEN** the screen says that the online backup holds the whole computer, and does not send the shorter save there

### Requirement: The receipt says what was saved

After a save, the page SHALL show the name and folder of the file, and its numbers of apps and settings. An app whose settings another try can get SHALL have a row with its reason. Any other loss SHALL be there and in the title. Omissions, what stays by a rule and the notes SHALL be behind one button. A note about a login that is or can be in the file SHALL be open. The receipt SHALL name a thing once and SHALL NOT say that a file holds no passwords. Only the title "Saved" SHALL have the tick.

#### Scenario: Settings are missing
- **GIVEN** the engine did not save the settings of an app
- **WHEN** the receipt opens
- **THEN** with the reason `not_readable`, `failed` or not known, the app has a row that says that only the app is saved, with the button "Try again"
- **AND** with another reason the title counts the app, the page lists it with the reason, and there is no tick

#### Scenario: The engine failed at some settings
- **GIVEN** a module has the status `error` without a reason, or `configsCaptureErrors` holds a text
- **WHEN** the receipt opens
- **THEN** the module counts as `failed`, and its app has its row
- **AND** the text of the engine stands only behind "Details"
- **AND** when no row names a loss, the page says that Endstate had a problem with some settings, and there is no tick

#### Scenario: Settings stay on this computer by a rule
- **WHEN** the engine keeps settings back, for example because they belong to an account
- **THEN** the receipt says on the page of how many apps the settings stay on this computer, and the title stays "Saved"
- **AND** it names them behind the button "What else?"

#### Scenario: The engine found a login in the saved settings
- **WHEN** the engine says that saved settings have an address with a login, or that it could not check earlier settings for one, or that the save keeps some which can hold one
- **THEN** its sentence stands open on the page, and not behind a button

#### Scenario: A step after the save fails
- **WHEN** the file is written and a later step of the app fails
- **THEN** the title stays, and the line below it says what failed in place of the folder

#### Scenario: The saved file is the baseline of scheduled checks
- **GIVEN** scheduled checks compare this computer with a file
- **WHEN** a save with something left out would go to that file
- **THEN** nothing is written, and the screen asks for another name

### Requirement: The receipt says to copy the file off only when that helps

The receipt SHALL say to copy the file off, unless the path of the file says that it is elsewhere: on another drive or a share, or in a folder with the name of a known service that copies files.

#### Scenario: The file went to a stick
- **WHEN** the person chose a folder on another drive
- **THEN** the receipt names that folder, and does not say to copy the file off

#### Scenario: The path does not say where the file is
- **WHEN** the file is in a folder with a name that a service and an ordinary folder can both have, for example "Box"
- **THEN** the receipt says to copy the file off

### Requirement: Notes of the engine are on the screen

A note SHALL stand for each warning of the engine and for each warning of a Windows or desktop module, before the save and on the receipt, unless the screen says the same at an app or at settings. A note SHALL NOT name an option of the command line.

#### Scenario: The engine warns about the capture
- **WHEN** the answer holds a warning, for example that a version was not recorded
- **THEN** the screen counts the notes beside the numbers and opens them on request
- **AND** the receipt opens them with the button "What else?", except a note about a login, which stands open

### Requirement: Save works by keyboard, by screen reader and in a small window

Every control SHALL be reachable with the keyboard. The tray SHALL be one stop of the Tab key, with the arrow keys between the apps. The name of a tile SHALL say its state in words. Escape SHALL close the card, then the filter. At 800 by 600, the heading, the tray, the counts and the Save button SHALL be in sight together. With reduced motion, nothing moves.

#### Scenario: The look gives many lines
- **WHEN** there are more lines about places, warnings and earlier choices than the window has room for
- **THEN** the one about a loss, or else about a place that could not be read, stands below the title, the button with the notes counts and opens the others, and the Save button is whole

#### Scenario: Keyboard alone
- **WHEN** a person uses only the keyboard
- **THEN** they can open an app, leave it out, name the file, choose a place and save
- **AND** closing a card returns the focus to its app
