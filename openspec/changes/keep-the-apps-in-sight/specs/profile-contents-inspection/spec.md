## MODIFIED Requirements

### Requirement: Every listed profile offers an in-app contents summary

The first page of Set up SHALL show of each save that the engine can read the number of its apps, small pictures of them and its day. A press on it SHALL open the board of the setup, which SHALL show every app of the save at once, before the engine has looked at the computer. The board SHALL offer **About this save** with the rest of what the file is, also during the look. There SHALL be no second page with the apps of a save.

#### Scenario: Affordance is present on each profile card
- **WHEN** the page lists a save and the engine has read it
- **THEN** its row has the number of its apps and the day it was saved
- **AND** a row whose file nobody has read keeps its place, and claims nothing

#### Scenario: Summary opens for the chosen profile
- **WHEN** the person presses a save
- **THEN** the board shows its apps with their names and icons, and the look at the computer begins
- **AND** Back leads to the list of the saves

#### Scenario: Summary is closed until requested
- **WHEN** the person opens **About this save**
- **THEN** a dialog has when it was made, what it holds, where the file is, and what can be done with it
- **AND** nothing of the dialog is shown before the person asks

#### Scenario: The person deletes the save during the look
- **WHEN** the person says yes to deleting the save while Endstate still looks
- **THEN** the app drops the look, and the list of the saves shows
- **AND** the dialog of a person who does not delete stays open when the look ends

### Requirement: Inspecting a profile changes nothing

Reading what a save holds SHALL be read-only. The GUI SHALL use only the profile inspection of the engine for it, one file after the other, and SHALL read a file again only after it changed. It SHALL NOT look at the computer, install, or change anything for it. A file that is only online SHALL NOT be read, because that would fetch it.

#### Scenario: Inspection does not start a run
- **WHEN** the first page of Set up shows what the saves hold
- **THEN** no save is opened, and no look at the computer begins
- **AND** no command that changes the computer runs

#### Scenario: Inspection uses its own read-only command boundary
- **WHEN** the GUI needs to know what a save holds
- **THEN** it asks only the profile inspection of the engine, which reads the file and not the computer
- **AND** for a plain setup file, **About this save** also reads the packages that the file names

### Requirement: Summary reports what the profile will apply

**About this save** SHALL have the time at which the file was made when the file records one, the number of its apps, the number of apps whose settings it holds, and the settings of the system by their kind. Settings whose app is not in the save, and settings whose app Endstate does not know, SHALL be named as such. They SHALL NOT raise the number of apps with settings. It SHALL call no file and no entry a setting.

#### Scenario: Apps and settings are counted
- **WHEN** a save holds 72 apps and settings that belong to 8 of them
- **THEN** it reads "72 apps, the settings of 8 apps"

#### Scenario: Applications are named
- **WHEN** the engine gives an app a display name
- **THEN** the board shows that name, and the search finds the app by its package too

#### Scenario: Application carries settings
- **WHEN** an app of the save has settings in it
- **THEN** the group of the settings has its name once

#### Scenario: Settings-only application remains visible
- **WHEN** a save holds settings for an app that it does not have
- **THEN** the group of the settings names them, and says that their app is not in this save

#### Scenario: Unidentified settings ownership does not inflate the app count
- **WHEN** the engine cannot say which app some settings belong to
- **THEN** the group of the settings has a row for them that says so, and no number of apps counts them

#### Scenario: Capture file counts stay technical
- **WHEN** some settings have one or more captured entries
- **THEN** their number is only behind **Configuration details**

#### Scenario: Capture timestamp is shown when recorded
- **WHEN** the save records when it was made
- **THEN** the summary has the day and the time

#### Scenario: Capture timestamp is absent
- **WHEN** a save records no time
- **THEN** the summary says that the file does not say when, and no date is invented

### Requirement: Settings-free and app-free profiles read as normal outcomes

A save without settings, or without apps, SHALL be described like any other, by what it holds. The GUI SHALL NOT present either as a warning or an error.

#### Scenario: Install-only profile
- **WHEN** a save holds no settings
- **THEN** its summary has the number of apps, and no group of settings

#### Scenario: Settings-only profile
- **WHEN** a save holds settings and no apps
- **THEN** its summary says "0 apps" beside the settings that it has, without a warning

#### Scenario: Package-only profile
- **WHEN** the `sourceInventory` of a file lists packages, and it names no apps and no settings
- **THEN** the summary names the packages for each package manager and lists them

#### Scenario: Unreadable package list claims nothing
- **WHEN** the list of packages of the file cannot be read
- **THEN** the summary names no packages, and the rest of it is unchanged

### Requirement: The summary never exposes raw provenance ids

The summary SHALL NOT use a module id, a capture id or a config set id as the name of anything. Settings without a name SHALL keep a row with neutral words. The ids and the packages SHALL stand only behind **Configuration details**, which is there only with the setting for details. The place of the file SHALL be in the summary, because a person can look for it.

#### Scenario: Unresolvable module stays unnamed
- **WHEN** the engine has no name for some settings
- **THEN** their row has neutral words, and no id

#### Scenario: Identifiers live behind the disclosure
- **WHEN** the setting for details is on and the person opens **Configuration details**
- **THEN** the ids, the packages and the version of the file are shown

#### Scenario: Disclosure is absent by default
- **WHEN** the setting for details is off
- **THEN** there is no **Configuration details**, and no id is anywhere in the summary

## REMOVED Requirements

### Requirement: App and app-settings inventories are independently navigable

**Reason**: The dialog with two tabs repeated the apps that the board of the setup shows, with less about each of them. The board has the search, the list and a card for each app.
**Migration**: The apps are on the board. The settings are behind "See them" there, and in the groups of **About this save**.
