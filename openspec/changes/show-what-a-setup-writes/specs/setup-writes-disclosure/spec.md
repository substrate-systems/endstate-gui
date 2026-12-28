## Purpose

Defines what a person sees of a setup before it writes, installs or checks something, and how the GUI passes their choices to the engine.

## ADDED Requirements

### Requirement: The preview shows one answer of the engine

The setup screen SHALL show the rows, statuses and reasons of one answer of the engine and the ticks of the person, and nothing of an answer before it. Each look SHALL be `apply --dry-run --show-left-out`, whose answer has every row of the setup in its order and says in `selected` whether the run brings it. A ticked row of settings or files that the run does not bring SHALL read "Not in this run".

#### Scenario: The person leaves an app out

- **WHEN** a look has the lists of a run that leaves an app out
- **THEN** the app keeps its row, its place in the list and its empty box

#### Scenario: The engine does not bring a ticked row

- **GIVEN** the person ticked the files of the setup itself, or the settings of an app
- **WHEN** a look with these lists says `selected: false` for them
- **THEN** each of these rows reads "Not in this run"

#### Scenario: The engine brings a part of a ticked row

- **GIVEN** the person ticked settings that have both files and app preferences, and their app is not in the run
- **WHEN** a look with these lists says `selected: true` for the files and `selected: false` for the preferences
- **THEN** the row says that its files come along and its app preferences do not, and it does not read "Not in this run"

#### Scenario: The answer has another shape

- **WHEN** a list is no list, a row has no `selected`, or a row has a place that is no text
- **THEN** the screen says that this app cannot read the answer, and no run can start

### Requirement: The first look at a setup restores nothing

The GUI SHALL ask the engine with `plan` what the setup writes, and then for a look without `--enable-restore`. When the engine cannot answer one of the two, the GUI SHALL show the engine's message and no preview.

#### Scenario: A person opens a setup

- **WHEN** a person selects a setup
- **THEN** the GUI runs `plan`, and then `apply --dry-run` without `--enable-restore`

#### Scenario: The engine cannot read the setup

- **WHEN** `plan` ends with an error
- **THEN** the screen shows the engine's message, and the GUI runs no `apply`

#### Scenario: A look fails after a run

- **GIVEN** the person goes back to their choices after a failed run, and the look fails too
- **WHEN** the person asks for the preview again and it succeeds
- **THEN** every box is as the person left it

### Requirement: Setting up needs an engine that keeps to the preview

When the engine does not report `features.restoreFilter.manifestEntries`, `--show-left-out` for `plan` and `apply`, and `--expect-manifest-hash` for `apply`, the GUI SHALL run neither of the two. It SHALL show "Setting up needs a newer engine. Update the app, then try again."

#### Scenario: The engine is older

- **GIVEN** an engine without one of these
- **WHEN** a person selects a setup
- **THEN** the screen shows the sentence, and the GUI runs no `plan` and no `apply`

### Requirement: The app list shows where a package comes from

The GUI SHALL show "Source: " and the source under the name of an app when the engine reports `otherSource` for it, or when its package manager is not the usual one of this system, also when the name is the package. The box of an app with `otherSource` SHALL start unticked, also while its package manager is missing. Every other box SHALL start ticked, except that of an app with a place on a network.

#### Scenario: A package has another source

- **GIVEN** a row with an `otherSource`
- **WHEN** the app list shows the row
- **THEN** a line under the name reads "Source: " and the source, and the box of the app is unticked

#### Scenario: A package has another package manager

- **GIVEN** a Windows computer, and an app of the driver `chocolatey`
- **WHEN** the app list shows the row
- **THEN** a line reads "Source: Chocolatey", and the box of the app is ticked

#### Scenario: The person does not tick the app

- **WHEN** the person applies a setup in which an app of another source is unticked
- **THEN** `--only` leaves this app out of the look, the run and "Verify setup"

#### Scenario: The package manager of the app is missing

- **GIVEN** an app with the reason `backend_unavailable`
- **WHEN** the app list shows the row
- **THEN** it has a box, which starts unticked when the app has an `otherSource`

#### Scenario: Nothing is left for the run

- **WHEN** no app and no settings are ticked
- **THEN** the button that starts the run is off

### Requirement: The app list names the package behind a name

When the name that a row shows is not its package, the GUI SHALL show the whole reference on the row, where it does not stand before what the app is, and a screen reader SHALL hear "Package: " before it. It SHALL show no package only when name and reference differ in nothing but upper and lower case, or when the driver is `winget` and each space of the name is a dot in the reference. A row that joins several entries SHALL show the package of each.

#### Scenario: A name is not the package

- **GIVEN** a row with the name "Editor" and the package `Example.Editor`
- **WHEN** the app list shows the row
- **THEN** the row shows `Example.Editor`, and a screen reader hears "Package: Example.Editor"
- **AND** the box of the app is as it would be without it

#### Scenario: The name of a winget app spells its package

- **GIVEN** a row with the driver `winget`, the name "Example Editor" and the package `Example.Editor`
- **WHEN** the app list shows the row
- **THEN** it shows no package
- **AND** it shows one that is `ExampleEditor` or `Example.Editor.Beta`

#### Scenario: A package of another manager looks like the name

- **GIVEN** a row with the driver `chocolatey`, the name "Example Editor" and the package `example-editor`
- **WHEN** the app list shows the row
- **THEN** the row shows `example-editor`

### Requirement: The app list shows the version that a setup asks for

When a run would install an app and the setup asks for a version of it, the GUI SHALL show "Version: " and that version under the name, also when the install failed. A package of Nix has its version in the reference and SHALL have no such line. An app that is here already SHALL have none either.

#### Scenario: A setup asks for an older version

- **GIVEN** an app of winget, Chocolatey or Homebrew that is missing here, with the version `1.2`
- **WHEN** the app list, or the result of a failed install, shows the row
- **THEN** a line under the name reads "Version: 1.2"

### Requirement: An app with a place on a network waits for a tick

When the engine reports the reason `network_path_not_checked` for an app, the GUI SHALL give the app a box that starts unticked. A line SHALL read "The run looks at this place on a network: " and the place in full. Without the tick, `--only` SHALL leave the app out of the run and of "Verify setup".

#### Scenario: The person does not tick the app

- **GIVEN** an app that the setup looks for on a network, and another app
- **WHEN** the person applies the setup and presses "Verify setup"
- **THEN** `--only` names the other app in both commands, and the engine does not look at that place

### Requirement: Every app of the answer has a row

The rows of the app list SHALL come from `actions` of the answer. An event SHALL only update a row, found by the id and the package of the event. A row that is no app SHALL have a kind that the GUI sets, never one that an id or a name of the setup gives. A row that the engine made for settings, which it marks with `standsFor`, SHALL have no box in the app list, because the box of its settings decides for it.

#### Scenario: The engine sends no event for an app

- **GIVEN** an app in `actions` without an event
- **WHEN** the app list shows
- **THEN** the app has its row and its box, at its place in the order of the setup

#### Scenario: An id looks like a row of the screen

- **GIVEN** apps whose ids are `copy:notes` and `home-manager configuration`
- **WHEN** the app list shows
- **THEN** each of them has its row and its box

#### Scenario: The setup has settings and not their app

- **GIVEN** a setup with the settings of `editor` and no such app, for which the engine adds a row
- **WHEN** the person ticks these settings
- **THEN** `--only` holds the id of that row
- **AND** the row reads MANUAL when the app is not here, because the setup does not install it

### Requirement: Apps that share an id have one box

`--only` takes every app of a setup with exactly the given id. The GUI SHALL give the rows that share an id one box, SHALL show them together, and SHALL show the source of each. The box SHALL start unticked when one of these rows does. A row that joins several entries SHALL have a box when a run can bring one of them. The GUI SHALL pass an id to the engine, and match rows by it, exactly as the setup has it.

#### Scenario: One of two apps with one id has another source

- **GIVEN** two rows with the id `editor`, one of them with an `otherSource`
- **WHEN** the app list shows them
- **THEN** they stand one under the other with one unticked box, and the count of the list takes them as one
- **AND** each has its own line "Source: "

#### Scenario: The engine skips one of them

- **GIVEN** two rows with one id, and the engine skips one
- **WHEN** the app list shows them
- **THEN** the box stands on the row that the run can install

#### Scenario: Two ids differ only in a space

- **GIVEN** a setup with the ids `tools` and `tools `, the second with a space at its end
- **WHEN** the app list shows them
- **THEN** each of them has a box of its own

### Requirement: Two apps with one name can be told apart

The GUI SHALL name a package manager as its users know it, such as "Nix" or "Homebrew". When two apps have one name and other sources, their rows SHALL show the source, in the preview, in the result of a run and in its check. The result SHALL keep one row for each of them.

#### Scenario: One of two apps with one name fails

- **GIVEN** two apps with the name "Editor", one from Homebrew and one from another source
- **WHEN** the run installs the first one and fails to install the second one
- **THEN** both rows of the result show their source under the name
- **AND** "Verify setup" names the source of the one that did not pass

### Requirement: Only the person or another row changes a tick

A tick on an app SHALL count while its row has the same id, package, version, package manager, source and place on a network. The tick on the setup's own part SHALL count while each of its rows and places is the same. When one differs, the box SHALL go back to its first state, and the screen SHALL read "This setup changed since you chose. Look at what is ticked." Nothing else SHALL change a tick, and a "no" SHALL stay in every case.

#### Scenario: The setup writes other files now

- **GIVEN** the box of the setup's own files is ticked, and the setup file changed
- **WHEN** a new look has another row for these files
- **THEN** the box is unticked, and the sentence shows
- **AND** no command asks for these files until the person ticks the box again

#### Scenario: An app comes from another source now

- **GIVEN** the person ticked an app of another source
- **WHEN** a new look has a third source for it
- **THEN** the box of the app is unticked, and the sentence shows

#### Scenario: The person ticks an app again

- **GIVEN** the person changed the boxes of the settings of an app, and then unticked the app
- **WHEN** the person ticks the app again
- **THEN** the boxes of its settings are as they were before

#### Scenario: The person changes the match of one app

- **WHEN** the person chooses another match for an app
- **THEN** this app starts with its first tick, and the other apps keep theirs

### Requirement: Every command gets the same lists

A look before a run, the run, a second try and "Verify setup" SHALL get the same `--only` and `--restore-filter`, from one function, also when every box is ticked. `--only` SHALL hold an id only when its ticked box approves it, when the engine made its row for ticked settings, or when it is a module of ticked settings. The word for the setup's own part SHALL go in `--restore-filter` next to any `--only`.

#### Scenario: Every box is ticked

- **WHEN** the person applies a setup with every box ticked
- **THEN** `apply` has `--only` with each app that has a box

#### Scenario: Two entries name one package

- **GIVEN** the entries `search` and `search-2` name one package, and the engine reports `duplicate_package` for the second
- **WHEN** the person unticks the first and applies the setup
- **THEN** `--only` holds neither of them

#### Scenario: An app is left out and the setup's own files are not

- **GIVEN** the box of the setup's own files is ticked, and one app is unticked
- **WHEN** the person applies the setup
- **THEN** the run gets both lists, leaves the app out and writes all of these files

#### Scenario: The settings of an app come without the app

- **GIVEN** an app that is here and unticked, with settings that are ticked
- **WHEN** the person applies the setup
- **THEN** `--only` holds the module and not the app, and the engine restores these settings

#### Scenario: A filter hides apps

- **GIVEN** the app list has a filter
- **WHEN** the person presses "Select all" or "Select none"
- **THEN** only the boxes on screen change

### Requirement: A run starts only after a look with its lists

A run SHALL start only when the screen shows the answer to exactly its lists. When the ticks changed since the last look, "Apply changes" SHALL look first. When the answer says nothing else than the screen, the run SHALL go on. Else the screen SHALL show the answer and wait, with "What this setup will do has changed. Look at it, then apply." The next press SHALL start the run, unless the answer changed again.

#### Scenario: The person leaves the setup as it is

- **WHEN** the person opens a setup and presses "Apply changes"
- **THEN** the run starts at once, with no look and no sentence before it

#### Scenario: The other ticks change nothing on screen

- **GIVEN** the person unticked an app after the preview
- **WHEN** the person presses "Apply changes"
- **THEN** the GUI looks once with the lists of the run, and the run starts

#### Scenario: The chosen settings bring something that was not on screen

- **GIVEN** the person ticked a setting after the preview, and with it Home Manager replaces files
- **WHEN** the person presses "Apply changes"
- **THEN** no run starts, and the screen shows the Home Manager row, the sentence about Undo and the notice
- **AND** the run starts when the person presses the button again

### Requirement: A run uses the setup file that the screen showed

Every look and every run SHALL have `--expect-manifest-hash` with the hash that `plan` gave for the file on screen. When the engine refuses with `MANIFEST_CHANGED`, the screen SHALL read "Nothing was done" and "The setup file changed. Look at it again before you apply it.", and SHALL offer a new look, also when settings are off. No run SHALL start before that look.

#### Scenario: The file changes before the run

- **GIVEN** the setup file lost an app after the preview
- **WHEN** the person presses "Apply changes"
- **THEN** the engine changes nothing, and the screen shows the sentence with a way to look again
- **AND** the new look shows the file as it is now, with the ticks of the rows that are the same

### Requirement: A restore covers only what the person chose

A command with a restore SHALL always have the ticked parts in `--restore-filter`, also when every setting is ticked. When nothing is ticked, the GUI SHALL ask for no restore.

#### Scenario: Some settings are chosen

- **GIVEN** a setup with the settings of two apps, and the person unticked one
- **WHEN** the GUI makes a new look or a run
- **THEN** `--enable-restore --restore-filter` names only the other one

#### Scenario: Nothing is chosen

- **GIVEN** **Install apps and restore settings** is chosen, and no box of the settings part is ticked
- **WHEN** the GUI makes a look or a run
- **THEN** the command has neither `--enable-restore` nor `--restore-filter`

### Requirement: Settings that cannot work have no box and say why

The settings part SHALL have a row for each module that the answer names in its preferences, its config sets or its restore rows. A row of which no part can come back SHALL have no box and SHALL give the reason, from the first look on. Settings of an app that is not here and not ticked SHALL read "Its app is not ticked." and SHALL get their box back with the app.

#### Scenario: One of two settings cannot work

- **GIVEN** the engine reports `setting_unavailable` for the settings of one app
- **WHEN** the settings part shows
- **THEN** these settings have no box and give the reason, and the settings of the other app have their box
- **AND** no list holds their module

#### Scenario: The run installs the app first

- **GIVEN** settings with the reason `target_not_detected`, and the run installs their app
- **WHEN** the settings part shows
- **THEN** the settings have their box

#### Scenario: The person unticks the app

- **GIVEN** an app that is not here, with its settings
- **WHEN** the person unticks the app
- **THEN** its settings have no box and read "Its app is not ticked."

#### Scenario: The person unticks settings that need a place

- **GIVEN** settings that fit two installations, for which the screen asks for one
- **WHEN** the person unticks these settings
- **THEN** the screen does not ask for the installation

#### Scenario: The setup gives the app of the settings another name

- **GIVEN** a setup that names an app "Notes", and settings of that app that belong to the module `apps.demo-console`
- **WHEN** the settings part shows
- **THEN** the name beside the box is the one from the engine's own list, and without one it is "Demo Console", made from the ID of the module
- **AND** no text of the setup stands beside the box, and the name "Notes" stands only in the list of apps

#### Scenario: An id is no id of a module

- **GIVEN** settings with an ID that has a comma or a space, or that does not start with a letter or a digit
- **WHEN** the settings part shows
- **THEN** these settings have no box and read "Its “id” in the setup file is unclear."
- **AND** no command gets that ID in `--restore-filter`

### Requirement: Files that a setup writes itself have one group and one box

The GUI SHALL show every restore row without a `module` in the group "Files this setup writes itself", also one that has only `claimedModule`, with the place in full. The group SHALL have one box, which starts unticked. With the tick, the filter SHALL also hold the word from `features.restoreFilter.manifestEntries`, which brings all of these rows, the Home Manager configuration too. The GUI SHALL NOT hold that word itself.

#### Scenario: The group shows

- **GIVEN** a setup that writes two files that belong to no app
- **WHEN** the person chooses **Install apps and restore settings**
- **THEN** the group shows both places, "2 files" at the right of its title and one unticked box

#### Scenario: The person ticks the group

- **WHEN** the person ticks the box and applies the setup
- **THEN** `--restore-filter` holds the chosen settings and the engine's word

#### Scenario: The person does not tick the group

- **WHEN** the person applies the setup without the tick
- **THEN** `--restore-filter` does not hold the word, and the run writes none of these files

#### Scenario: A row needs more than its place

- **WHEN** a row writes a whole folder, deletes files, changes a Windows setting or holds the Home Manager configuration
- **THEN** a line under the place says so in plain words
- **AND** the line of the Home Manager configuration says whether it runs programs from this setup, from outside it or from the internet

#### Scenario: A file comes from outside the setup

- **GIVEN** a row whose source is a full path, leaves the folder of the setup, starts in the home folder or at a variable, or leads elsewhere through a link (`sourceLeadsTo`)
- **WHEN** the group shows the row
- **THEN** a line reads "Copies from outside this setup: " and the source, and the group counts "items"
- **AND** a second line reads "Contacts another computer" when a place of the row is on a network, also when the place has one of the longer Windows forms for it

#### Scenario: A row brings Windows settings from a file

- **WHEN** a row has the type `registry-import`
- **THEN** its line says that the list does not name these settings

#### Scenario: A row is no single file

- **GIVEN** a group with a file and a Windows setting, or with a whole folder
- **WHEN** the group shows its count
- **THEN** it counts "items", not "files"

#### Scenario: A row has a type that the GUI does not know

- **WHEN** a newer engine lists a row of an unknown type without a `module`
- **THEN** the group shows its place and its type, and says that Undo may not bring back what was there

#### Scenario: The person takes the restore back

- **GIVEN** the box is ticked
- **WHEN** the person chooses **Install apps only** and then **Install apps and restore settings** again
- **THEN** the box is unticked

### Requirement: The group shows checks of places on a network

The GUI SHALL show each place in `networkPaths` of `plan` as a row in the group of the setup's own files, under the same box and below the line "Also checks places on your network or another computer:". Without files of its own, the setup SHALL have the group "Places this setup checks itself", and the line starts with "Checks". Without the tick, neither the run nor "Verify setup" SHALL ask the engine for these places.

#### Scenario: The setup writes no files itself

- **GIVEN** a setup without files of its own, and `networkPaths` with two places
- **WHEN** the person chooses **Install apps and restore settings**
- **THEN** the group "Places this setup checks itself" shows "2 places", the line, a row for each place and one unticked box

#### Scenario: The setup also writes files itself

- **GIVEN** a setup with files of its own and `networkPaths` with two places
- **WHEN** the group shows
- **THEN** the count of its title is that of the files, and "2 places" stands at the right of the line above the places

#### Scenario: The person ticks the group and checks the setup

- **WHEN** the person ticks the box, applies the setup and presses "Verify setup"
- **THEN** `verify` gets the same `--restore-filter` as the run, with the engine's word

#### Scenario: The person chose only settings of apps

- **WHEN** the person applies the setup without the tick and presses "Verify setup"
- **THEN** the `--restore-filter` of `verify` does not hold the word, and the engine contacts no place in `networkPaths`

#### Scenario: The person chose apps only, or nothing to restore

- **WHEN** the person applies the setup and presses "Verify setup"
- **THEN** `verify` gets `--no-restore`, and the engine contacts no place in `networkPaths`

### Requirement: The screen does not promise more than Undo does

A row SHALL say so when Undo does not bring back what it replaces: the Home Manager configuration, a file that Home Manager places, and a row of a type that the GUI does not know. These rows SHALL stand first in the group. While the run includes one, the line below the choice SHALL NOT say that everything can be reverted. It SHALL say that Undo does not bring back everything. When the rows stand behind a button, the line beside it SHALL lead to them.

#### Scenario: The person ticks a group with such a row

- **GIVEN** a setup with a Home Manager configuration
- **WHEN** the person ticks the group
- **THEN** the line reads "Settings are backed up first. Undo does not bring back everything."
- **AND** the line of this group says that its button "See them" says what, and the line of the settings does not
- **AND** it reads "Settings are backed up first, and Undo brings them back." again without the tick

#### Scenario: Undo brings back every row

- **GIVEN** a group with only files, folders and Windows settings
- **WHEN** the person ticks the group
- **THEN** the line still says that Undo brings the settings back

### Requirement: Settings of an app that Undo does not bring back are on screen

The line below the choice SHALL cover all that the run restores, also the settings of apps. When Undo does not bring back a row of the ticked settings, or the answer names a Home Manager configuration that has no row in the setup's own group, the GUI SHALL show it in the group "Also part of these settings". The group has no box, because it goes with these settings.

#### Scenario: Home Manager places the settings of an app

- **GIVEN** the settings of an app are ticked, and the answer has `homeManager`
- **WHEN** the settings part shows
- **THEN** the group has a row for Home Manager, which says that Undo does not bring back what it replaces
- **AND** the line below the choice does not say that everything can be reverted

#### Scenario: A setting of an app has a type that the GUI does not know

- **WHEN** a newer engine lists a row of an unknown type with the `module` of ticked settings
- **THEN** the group shows its place and its type, and says that Undo may not bring back what was there
- **AND** the row goes when the person unticks these settings

### Requirement: Warnings of the engine are on screen

The GUI SHALL show each warning of the engine about the setup, also one about a part that the setup cannot bring. It SHALL leave a warning away only when it says of a row on screen what the empty box of that row says already. The result of a run SHALL hold only what was in the run.

#### Scenario: The setup has a part that nothing can bring

- **WHEN** the engine warns of a part that has no row on screen
- **THEN** the preview shows the warning

#### Scenario: The person left the setup's own files out

- **GIVEN** the box of these files is empty
- **WHEN** the preview or the result shows the warnings of the engine
- **THEN** none of them says that the run leaves these files out

### Requirement: Text from a setup shows in full

The GUI SHALL show each text that a setup brings, such as a name, a place, a source, a package, a version, a pattern or the value of a Windows setting, as one cleaned line that wraps. A cleaned line has no line breaks, no characters that show nothing or turn the reading direction, and a few marks at most on one letter. The GUI SHALL NOT cut such a text. The same holds for a message of the engine.

#### Scenario: A text is long

- **GIVEN** a setup in which each of these texts has some hundred characters
- **WHEN** the preview or the result shows them
- **THEN** each of them is there to its last character, on as many lines as it needs

#### Scenario: A source has a line break

- **WHEN** a source has a line break or a direction character
- **THEN** its line shows the source without them

### Requirement: The app claims no more than it can show

No text of the app SHALL deny these limits. The screen does not show:

- what is inside a settings file
- whether a package is what its name says
- what an installer or a Home Manager configuration does
- that two letters only look alike
- a contact with another computer that already happened

#### Scenario: A text speaks of a package or a file

- **WHEN** a text of the setup screen names a package, a file or a configuration
- **THEN** it says what the setup and the engine name, and not that Endstate checked its content

### Requirement: The files of a setup do not run alone beside apps that are left out

The engine takes no empty `--only`. When the box of the files or places of the setup is ticked, and the setup has apps of which none is ticked, and no settings are ticked, the GUI SHALL start no run, and SHALL say beside the button that this part runs only together with an app or with settings.

#### Scenario: Only the files are ticked

- **GIVEN** a setup with one app and one file of its own
- **WHEN** the person ticks the file and unticks the app
- **THEN** the button cannot be pressed, and a message beside it says to tick an app or settings too

#### Scenario: The setup has no app

- **GIVEN** a setup that has only files of its own
- **WHEN** the person ticks them
- **THEN** the run can start, and no message shows

### Requirement: A setup whose ids cannot name its apps runs only as a whole

The engine takes no `--only` from a setup in which an app has an empty id, or an id with a comma or with a space at its start or end. When such a setup has an app that is left out, the GUI SHALL start no run and SHALL show one message for the whole setup. With every app ticked, the run SHALL go without `--only`. Settings whose id is unclear in this way SHALL have no box.

#### Scenario: The person leaves an app out

- **GIVEN** a setup with the apps `browser`, `notes` and `editor,player`
- **WHEN** the person unticks `notes`
- **THEN** a message says that Endstate cannot leave out apps of this setup, and names both ways on: select all apps, or correct the "id" in the setup file
- **AND** the run cannot start

#### Scenario: Every app is ticked

- **GIVEN** the same setup
- **WHEN** every app is ticked and the person applies the setup
- **THEN** no message shows, and `apply` runs without `--only`

### Requirement: The message about an unclear id names its apps

The message SHALL name each app with an unclear id by the name that the app list shows, and SHALL say what an id must not be. An app without a name SHALL be named by its id in quotation marks, and an empty id by the package. When another app has the same name, the id SHALL stand beside the name. With more than three such apps, the message SHALL name three and say how many more there are.

#### Scenario: One app has an unclear id

- **GIVEN** the app "Editor and player" with the id `editor,player`, and an app that is left out
- **WHEN** the message shows
- **THEN** it says that “Editor and player” has an unclear “id” in the setup file, and that an id must not be empty, contain a comma, or start or end with a space

#### Scenario: Five apps have an unclear id

- **WHEN** the message shows for five apps
- **THEN** it names the first three and ends the list with "and 2 more"

### Requirement: An unclear id beside an app that waits for a tick stops the setup

When a setup whose ids cannot name its apps also has an app from another source, or an app with a place on a network, the GUI SHALL start no run, whatever is ticked. The message SHALL say which of the two it is, and SHALL NOT ask the person to select all apps.

#### Scenario: One of the apps comes from another source

- **GIVEN** a setup with the apps `browser`, `notes` and `editor,player`, in which `notes` has another source
- **WHEN** the person ticks every app
- **THEN** a message says that Endstate cannot run this setup, names the app with the unclear id, and asks to correct that id
- **AND** the run cannot start

### Requirement: The confirmation of an undo says what Home Manager does not give back

Before a person confirms an undo of a setup that activated a Home Manager configuration, the screen SHALL say "This undo does not bring back what Home Manager replaced." It SHALL take this from the result of the run on screen, or from the engine's history (`generations`) for an older run. When neither says that the setup activated one, the screen SHALL NOT mention it.

#### Scenario: The run on screen activated a configuration

- **WHEN** the person opens "Preview undo" or "Undo settings" of that run
- **THEN** the sentence stands above the button that confirms the undo

#### Scenario: An older run activated a configuration

- **GIVEN** the history of the engine has a `homeManager` record for the run, without `activationFailed`
- **WHEN** the person opens **Undo changes** in the profile list
- **THEN** the confirmation has the sentence, and the result says that the files that Home Manager placed stay

#### Scenario: Nothing stored says so

- **GIVEN** an older run without such a record, or an engine without a history
- **WHEN** the person opens **Undo changes**
- **THEN** the confirmation does not mention Home Manager

### Requirement: The result names the Home Manager configuration

When the engine reports the item `home-manager` in the phase `config`, the run SHALL show one row "Home Manager configuration" with a plain sentence for its status. A failure SHALL be one of the configuration, never of an app. A status that the GUI does not know SHALL show as not known. The row SHALL NOT count as an app or as a setting. When an event is missing, `homeManager` in the result of the run SHALL decide.

#### Scenario: The configuration is active

- **WHEN** the engine sends `configuring` and then `configured`
- **THEN** one row reads "ACTIVATED Home Manager configuration · It is active now"
- **AND** the row stays after an undo of the setup

#### Scenario: The activation fails

- **WHEN** the engine sends `failed` with the reason `target_collision`
- **THEN** "Needs attention" has the row, and it says that another part of this setup writes the same files

#### Scenario: The person has a configuration of their own

- **WHEN** the engine sends `action_required`
- **THEN** the row reads MANUAL, says that the configuration is not active and asks the person to import the module that Endstate made

#### Scenario: The engine sends a status that the GUI does not know

- **WHEN** the item has the status `postponed`
- **THEN** the row reads "UNKNOWN Home Manager configuration · What happened to it is not known"

#### Scenario: The run ends without the end of the activation

- **GIVEN** the last event of the item is `configuring`
- **WHEN** the run is over and its result does not say `activated`
- **THEN** the row says that the outcome is not known

#### Scenario: The check after the setup

- **WHEN** "Verify setup" gets a `home-manager` result that did not pass
- **THEN** the line has the same name and a plain reason, and not the engine's message
