## ADDED Requirements

### Requirement: Nothing shows without the engine feature

The app SHALL show extensions and tools, and give `--install-added`, only when the engine announces `features.additions`.

#### Scenario: An older engine

- **WHEN** the engine does not announce `features.additions`
- **THEN** no page names extensions or tools
- **AND** no command has `--install-added`

### Requirement: A setup offers extensions and tools in one place

The set-up page SHALL offer everything with the status `can_install` in one line with a switch, which is on at first. With the switch on, the run SHALL name each of them that has a tick, and no other addition.

#### Scenario: A person leaves one out

- **WHEN** the person takes the tick of one tool away and starts the setup
- **THEN** the run names every other ticked addition in `--install-added`
- **AND** does not name that tool

#### Scenario: The switch is off

- **WHEN** the person turns the switch off and starts the setup
- **THEN** the run has no `--install-added`

#### Scenario: The app of an extension stays out

- **WHEN** the person leaves out an editor that is not on this computer
- **THEN** its extensions are not in the run, and the count on the page is without them

#### Scenario: Only extensions are new

- **WHEN** every app is here, and an extension can be installed
- **THEN** the setup can start

#### Scenario: A file that was made for others

- **WHEN** the setup comes from a file without additions
- **THEN** the page has no such line

### Requirement: The list has a tick for each of them

The list behind the line SHALL have a tick for each addition that can be installed, set at first. It SHALL put extensions below the name of their editor, and all other tools together. It SHALL say once that they are programs of their makers and run with the rights of the person. Additions that Endstate does not install SHALL have no tick.

#### Scenario: A public shop was asked

- **WHEN** the look reports `additions_shop_asked`
- **THEN** the list says so in one sentence, and no dialog opens

### Requirement: An editor has its extensions on its card

The card of an editor SHALL say how many extensions the save has for it, and SHALL have a switch for those that can be installed.

#### Scenario: Leaving out the extensions of one editor

- **WHEN** the person turns the switch for the extensions on the card off
- **THEN** the run names none of them, and still names the tools that have a tick

### Requirement: Extensions and tools are no apps

The progress of a run SHALL name the extension or tool that it installs, and no count of apps SHALL have it.

#### Scenario: A tool is installed

- **WHEN** an item of the phase `additions` arrives
- **THEN** the page names it beside the progress
- **AND** the count of finished apps stays as it is

### Requirement: The result says what came and what is left

The result SHALL say how many extensions and tools came, with their names behind a button. The rest SHALL stand under “Left for you”, with one row for each reason and the names behind a button. A row about an app that is not there SHALL name the app. An addition that the person left out SHALL have no row. The app SHALL show a command of the engine as text and never run it.

#### Scenario: Several tools for one reason

- **WHEN** the run leaves three tools that Endstate does not install
- **THEN** one row says so, and its button opens the three names

#### Scenario: A tool that Endstate never installs was not asked for

- **WHEN** the look says `by_hand` for a tool, and the run says `not_asked`
- **THEN** the result has the reason of the look

#### Scenario: Only an extension failed

- **WHEN** the outcome is `partial` and every app and setting is done
- **THEN** the title says that not everything is done, and the row names the extension

### Requirement: A save says which extensions and tools it has

The save page SHALL say the number of extensions on the card of their editor. The receipt SHALL say the number of extensions and tools in the file. What a list did not give, and what a save does not hold, SHALL be a note like every other note of a save.

#### Scenario: A receipt

- **WHEN** the file has extensions and tools
- **THEN** the receipt says how many beside the number of apps

#### Scenario: A list could not be read

- **WHEN** capture reports `additions_unread`
- **THEN** a note says that extensions or tools are missing from the save
- **AND** the title says that not everything was saved

### Requirement: Undo takes them back

The page before an undo SHALL say how many extensions and tools leave. The result SHALL say what left, and SHALL name what stays or came back. Where the app can undo a run, a run that added only extensions and tools SHALL have an undo. Where it cannot, as on Windows, the result SHALL say that they stay. The history SHALL name them in the setup that added them.

#### Scenario: A run that added only tools

- **WHEN** every app was here, and a tool came
- **THEN** the result offers the undo

#### Scenario: Windows

- **WHEN** a run on Windows added tools
- **THEN** the result says that the extensions and tools stay

#### Scenario: A tool has another version now

- **WHEN** the undo leaves a tool with the reason `another_version`
- **THEN** the result names it and says why it stays
