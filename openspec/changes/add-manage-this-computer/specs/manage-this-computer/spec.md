## Purpose

Defines the screen "Manage this computer": how it shows the installed apps, their updates and what changed since the last save, and how it speaks of what nobody checked.

## ADDED Requirements

### Requirement: The screen looks when a person opens it

The screen SHALL run `scan` when a person opens it, and `updates` when `scan` has answered. It SHALL give `scan` the last save of this computer, when there is one.
The apps SHALL be usable as soon as `scan` has answered, while the look for updates runs.

#### Scenario: Open the screen

- **WHEN** a person with a save opens Manage
- **THEN** the GUI runs `scan` with that save, and then `updates`

#### Scenario: The look for updates still runs

- **GIVEN** an answer of `scan` and no answer of `updates`
- **WHEN** the person looks at the screen
- **THEN** the heading says "Checking for updates"
- **AND** the person can open the card of each app

#### Scenario: Another run of Endstate uses the package managers

- **WHEN** the engine sends the event `waiting`
- **THEN** the screen says that it waits for another run of Endstate

#### Scenario: Another command stops the look

- **WHEN** a source in the answer of `updates` failed with the reason `stopped`, and the screen is still open
- **THEN** the GUI starts `updates` again, at most three times and never while another command runs that needs the package managers

#### Scenario: One package manager is slow

- **GIVEN** an engine that sends an `updates` event for each package manager
- **WHEN** one of them has answered and another one still looks
- **THEN** the heading says how many apps can be updated, and the person can update them
- **AND** one line names the package managers that still look
- **AND** neither "Checked at" nor the number on the start screen shows before the whole answer

#### Scenario: Leave and come back

- **GIVEN** a person who leaves the screen while a look runs
- **WHEN** they come back
- **THEN** no second look starts

### Requirement: A look stands in nobody's way

Every other command of Endstate waits for a step of a look. So while a look runs, no second one SHALL start, and the GUI SHALL NOT start `updates` while the person is on another page. It SHALL start it when they come back. A person who comes back within two minutes of the scan SHALL see its answer again, without a new scan.

#### Scenario: Leave during the scan and save

- **GIVEN** a person who leaves the screen while the scan runs, and starts a save
- **WHEN** the scan ends
- **THEN** no `updates` and no second scan stands between them and the save

#### Scenario: Come back soon

- **GIVEN** a look that ended a minute ago
- **WHEN** the person opens the screen again
- **THEN** the apps and their updates are there at once, and the engine runs nothing

### Requirement: A look belongs to one state of the computer

A set up, an undo or an update that begins SHALL make each earlier look old, also a look that runs at that moment. A save SHALL do that when its file is written, because the look for it changes nothing. The same SHALL hold for another save under the same path. With an old look the screen SHALL look again when it is open. It SHALL show of an old look only the names and icons of its apps, dim, and its time. "Checked at" and the time on the door SHALL be the time of the older of the two looks.

#### Scenario: A save during a look

- **GIVEN** a person who starts a save while a look runs
- **WHEN** they come back to the screen after the file was written
- **THEN** a new scan starts, and the apps of the old look show dim, with its time

#### Scenario: The look for updates still runs

- **GIVEN** a person who sets up or undoes something while the look for updates runs
- **WHEN** they come back before it ends
- **THEN** the screen says "Finding your apps", and no app has a mark or takes a press
- **AND** the door gets no number from the old look

#### Scenario: The scan is old when it ends

- **GIVEN** a person who sets up or undoes something while the scan runs
- **WHEN** the scan ends
- **THEN** the app does not ask for updates, and a new scan starts when the screen is open

#### Scenario: Two looks at different times

- **GIVEN** a scan that began at 10:05 and an answer about updates of 10:07
- **WHEN** the screen says when it checked
- **THEN** it says "Checked at 10:05"

### Requirement: The screen shows what the engine reports

The GUI SHALL show the apps, the changes and the updates of the two answers, and SHALL NOT compare versions or decide what changed. It SHALL match an update to an app by `source` and `ref`. An answer without its list of apps SHALL show an error and no apps. One odd row SHALL NOT take the other apps away. An app without an icon SHALL show a tile with letters of its name.

#### Scenario: An answer without apps

- **WHEN** an answer has no list `apps`
- **THEN** the screen says that it could not read the answer
- **AND** it does not say that there are no apps or that nothing changed

#### Scenario: One odd row

- **WHEN** one row has an unknown `change` or an empty `source`
- **THEN** its app shows as not checked, and all other apps show as before

#### Scenario: A newer version without a direction

- **GIVEN** an app with the change `moved` and no `direction`
- **WHEN** the screen shows it
- **THEN** it says "Other version", not "Newer version"

#### Scenario: An update without an app

- **WHEN** `updates` names an app that `scan` does not have
- **THEN** the screen shows it with its reference as the name

### Requirement: "Not checked" is an answer of its own

The screen SHALL say how many apps were not checked, for updates or against the save, with each app counted once, and SHALL open them. The number, the filter and the card SHALL say what was not checked, because the same app can count as saved. It SHALL name each source, or part of one, that failed, with the reason that the engine gives. The card SHALL say what was not checked and why.

#### Scenario: A package manager fails

- **GIVEN** an answer of `updates` without updates in which one source failed
- **WHEN** the screen shows it
- **THEN** it says "No updates found", and the line below names the source, the reason and how many apps it leaves without an answer
- **AND** it does not say "Everything is up to date"

#### Scenario: An app that Endstate works with was not checked

- **GIVEN** an app with `neededByEndstate` that is in `notChecked`, or whose source Endstate does not ask
- **WHEN** no other app has an update
- **THEN** the app counts as not checked, and its card says why
- **AND** the screen does not say "Everything is up to date"

#### Scenario: The two looks do not agree about an app

- **GIVEN** an app with the change `gone` for which `updates` has an update
- **WHEN** the screen shows it
- **THEN** the app is on this computer and among the updates, because the look for updates is the later one
- **AND** its card says that it was not checked against the save, and why

#### Scenario: No answer about updates

- **WHEN** `updates` fails, or the engine does not have it
- **THEN** the apps stay on the screen
- **AND** the screen says that updates were not checked, and shows no number of updates

### Requirement: A sentence about everything needs an answer about everything

The screen SHALL say "Everything is up to date" and "Nothing changed since" only when it knows it of everything: every source of both answers was read, no app is without an answer, no other package of the system stays unchecked, and both looks are newer than the save and than the last save, set up or update. Otherwise it SHALL say "No updates found" and "No changes found".

#### Scenario: The scan did not read a source

- **GIVEN** an answer of `scan` in which every app is the same as in the save and one source failed or was left out
- **WHEN** the screen shows it
- **THEN** it says "No changes found since" and the date of the save

#### Scenario: Linux without a number of other packages

- **GIVEN** an answer of `scan` on Linux without `systemPackages`
- **WHEN** the screen shows it
- **THEN** it says that other packages of the system are not checked, and gives no number

#### Scenario: The save is from an older Endstate

- **WHEN** no app could be compared, because the save does not say which computer it is from
- **THEN** the screen asks the person to save again
- **AND** it does not say that the save is from another computer

#### Scenario: The save is from another computer

- **WHEN** no app could be compared, because the save is from another computer
- **THEN** the screen says so, and how many apps of the save are not here
- **AND** it does not say that nothing changed

### Requirement: One line says what matters most

The title SHALL say how it stands with all apps, and SHALL stay when a person looks at one group, except for the apps that a person updates by hand. Below it SHALL stand one line with at most one button: what the person just did, else what went wrong, in amber, else what changed since the save. An app SHALL keep its place from the look to the answer. The marks SHALL come one after the other, and all at once with reduced motion.

#### Scenario: One package manager did not answer

- **GIVEN** changes since the save, and a source that failed
- **WHEN** the look ends
- **THEN** the line names the source and has the button "Try again", and the number "changed" still stands below the apps

#### Scenario: Nobody answered

- **WHEN** no source for updates could be reached
- **THEN** the line says so, and there are no numbers and no marks at the apps

### Requirement: Apps as icons and as a list

The screen SHALL show all apps as icons, and as a list with names. An app with an update, a changed app, an app that is gone and an app that a person updates by hand SHALL each look different, not by colour alone. The list SHALL have each app in one group: "Can be updated", "Changed", "Apps" or "You update these by hand". The numbers of the groups SHALL add up to all apps in the list.

#### Scenario: An app that is gone

- **GIVEN** an app with the change `gone`
- **WHEN** the screen shows it
- **THEN** it says "Gone", and never "Missing"

#### Scenario: An app that a person updates by hand

- **GIVEN** an app with the group `manual`
- **WHEN** the screen shows it
- **THEN** it is in the group "You update these by hand"
- **AND** it counts neither as an update nor as not checked, when it was compared with the save

#### Scenario: A package manager that Endstate works with

- **GIVEN** an app with `neededByEndstate` and an update
- **WHEN** the screen shows it
- **THEN** it has no mark of an update, and no number counts it as one

#### Scenario: Two things to say about one app

- **GIVEN** an app with an update that was not compared with the save
- **WHEN** the screen shows it
- **THEN** it has the mark of the update and the mark "not checked against your save"

### Requirement: Find an app

A person SHALL be able to find an app by its name or its maker, and to see only one group. The icons SHALL fit on the screen for as many apps as possible. When they do not, the area SHALL scroll, and a button "More below" SHALL lead to the rest.

#### Scenario: Search

- **WHEN** the person types a part of a name
- **THEN** the screen says how many apps it found
- **AND** without a match it says that no app has that name

### Requirement: The card of an app

A press on an app SHALL open a card with its name, its maker, its version, what changed since the save and what is known about its updates. A field that the engine does not report SHALL be left out or named as not known. The card SHALL have no button to update, save, remove, install or go back to a version.

#### Scenario: Open and close

- **WHEN** a person opens the card with the keyboard and presses Escape
- **THEN** the card closes and the focus is on the same app again

#### Scenario: The app of the card is gone

- **GIVEN** an open card
- **WHEN** a new look no longer has its app, or the person leaves the screen
- **THEN** the card closes, and the other apps can be used

#### Scenario: A changed app

- **GIVEN** an app that had version 2.4.1 in the save and has 2.5.0 now
- **WHEN** the card opens
- **THEN** it shows both versions and the date of the save

### Requirement: Before the first save

Without a save, the screen SHALL show the apps and their updates, and SHALL offer to save this computer. It SHALL NOT speak of changes. "Check once a day" SHALL show only when the engine can register the daily check on this computer. Without a save it SHALL be disabled, with the button "Save this computer first".

#### Scenario: No save yet

- **GIVEN** a person without a save
- **WHEN** the scan has answered
- **THEN** the screen shows the apps and the button "Save this computer"
- **AND** it shows no number of changes
- **AND** "Check once a day" is disabled, with the button "Save this computer first" below it

#### Scenario: Endstate runs from an AppImage

- **GIVEN** an engine that cannot register the daily check
- **WHEN** a person with a save opens the screen
- **THEN** "Check once a day" does not show

#### Scenario: The save cannot be read

- **WHEN** `scan` fails because it cannot read the save
- **THEN** the screen shows the apps without changes, and the message of the engine
- **AND** no view says that there is no save

### Requirement: The screen works without a mouse and without motion

Each control SHALL be reachable with the Tab key in reading order. The icons SHALL be one stop, with the arrow keys to move between apps. A screen reader SHALL read for each app its name and what the screen shows about it, and SHALL be told when the heading changes. With reduced motion, nothing SHALL move. The screen SHALL work at 800 by 600 pixels.

#### Scenario: Move between apps

- **GIVEN** the focus on an app
- **WHEN** the person presses an arrow key
- **THEN** the focus moves to the app in that direction

#### Scenario: More below

- **GIVEN** more apps than fit on the screen
- **WHEN** the person moves with the Tab key
- **THEN** the button "More below" gets the focus after the apps
