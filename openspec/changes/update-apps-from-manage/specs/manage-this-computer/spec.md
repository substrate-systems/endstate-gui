## MODIFIED Requirements

### Requirement: The card of an app

A press on an app SHALL open a card with its name, its maker, its version, what changed since the save and what is known about its updates. A field that the engine does not report SHALL be left out or named as unknown. An app with an update SHALL have the button "Update it" when the engine reports `commands.install-updates`. An app that needs a restart, or whose update cannot start, SHALL have the reason in place of that button. The card SHALL have no button to save, remove, install or go back.

#### Scenario: Open and close

- **WHEN** a person opens the card with the keyboard and presses Escape
- **THEN** the card closes and the focus is on the same app again

#### Scenario: A changed app

- **GIVEN** an app that had version 2.4.1 in the save and has 2.5.0 now
- **WHEN** the card opens
- **THEN** it shows both versions and the date of the save

#### Scenario: Update one app

- **GIVEN** an app with an update and an engine with `commands.install-updates`
- **WHEN** the person presses "Update it"
- **THEN** the run starts for this app only, or its question opens when there is something to answer

### Requirement: Apps as icons and as a list

The screen SHALL show all apps as icons, and as a list with names. An app with an update, an app that needs a restart, an app whose update cannot start, a changed app, an app that is gone and an app that a person updates by hand SHALL each look different, not by colour alone. The list SHALL have each app in one group: "Can be updated", "Need a restart", "Cannot be updated now", "Changed", "Apps" or "You update these by hand". The numbers of the groups SHALL add up to all apps in the list.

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
- **THEN** it has the mark of the update and the mark "not checked"

#### Scenario: An update that waits

- **GIVEN** an app that needs a restart, and an app whose new version Endstate could not read
- **WHEN** the screen shows them
- **THEN** each has its own mark, group and number, and neither counts as an app that can be updated
