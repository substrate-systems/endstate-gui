## ADDED Requirements

### Requirement: Nothing shows without the engine feature

The app SHALL show extensions and tools, and give `--install-added`, only when the engine announces `features.additions`.

#### Scenario: An older engine

- **WHEN** the engine does not announce `features.additions`
- **THEN** no page names extensions or tools
- **AND** no command has `--install-added`

### Requirement: A setup offers extensions and tools in one place

The set-up page SHALL offer everything with the status `can_install` in one line with a switch, which is on at first when something has a tick. With the switch on, the run SHALL name each of them that has a tick, and no other addition. Where something can be installed, the line SHALL say that a person takes them only from a save they trust, with the switch or without it.

#### Scenario: A save from someone else

- **WHEN** the setup offers extensions or tools
- **THEN** the line says “Take them only from a save you trust” before the list is opened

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
- **AND** the line names that app, and the list says that they need it

#### Scenario: Only extensions are new

- **WHEN** every app is here, and an extension can be installed
- **THEN** the setup can start

#### Scenario: A file that was made for others

- **WHEN** the setup comes from a file without additions
- **THEN** the page has no such line

### Requirement: The list has a tick for each of them

The list behind the line SHALL have a tick for each addition that can be installed. It SHALL put extensions below the name of their editor, and all other tools together. It SHALL say once that they are programs of their makers and run with the rights of the person. Additions that Endstate does not install SHALL have no tick. The list SHALL stay open and keep the focus while the person changes something in it.

#### Scenario: An extension from the shop

- **WHEN** an extension can be installed, and the person changed nothing
- **THEN** it has its tick

#### Scenario: The first tick gives the line its switch

- **WHEN** only tools can be installed, and the person sets the first tick in the list
- **THEN** the list stays open with the focus in it
- **AND** the button for the list has the focus after it closes

### Requirement: No name of a tool goes out before the person takes it

A tool with the reason `shop_not_asked` SHALL have no tick at first. The list SHALL put these tools in one group, with one choice that takes all of them and a sentence that their names go to a public shop and that one can be private. The switch of the page SHALL NOT set their ticks. No preview SHALL have `--install-added`.

#### Scenario: The person changes nothing

- **WHEN** the person starts a setup with such tools and sets no tick
- **THEN** no command of the app has the name of one of them

#### Scenario: All of them

- **WHEN** the person uses the choice for all of these tools and starts the setup
- **THEN** the run names each of them in `--install-added`

#### Scenario: Only such tools

- **WHEN** nothing else can be installed, and none of them has a tick
- **THEN** the line has no switch and says that they stay off until the person chooses them

#### Scenario: The shop does not have a tool, or does not answer

- **WHEN** the run ends a tool as `by_hand` with `not_confirmed` or `shop_no_answer`
- **THEN** the setup goes on, and the result says why the tool did not come

### Requirement: An editor has its extensions on its card

The card of an editor SHALL say how many extensions the save has for it, and SHALL have a switch for those that can be installed. While the switch is there, it SHALL stand in the place of the number.

#### Scenario: Leaving out the extensions of one editor

- **WHEN** the person turns the switch for the extensions on the card off
- **THEN** the run names none of them, and still names the tools that have a tick

### Requirement: Extensions and tools are no apps

The progress of a run SHALL name the extension or tool that it installs, and no count of apps SHALL have it. It SHALL have no icon among the apps of a run or of the history.

#### Scenario: A tool is installed

- **WHEN** an item of the phase `additions` arrives
- **THEN** the page names it beside the progress
- **AND** the count of finished apps stays as it is

### Requirement: The result says what came and what is left

The result SHALL say how many extensions and tools came, with their names behind a button. The rest SHALL stand under “Left for you”, with one row for each reason and the names behind a button. A row about one addition SHALL have its name as the title. A row about an app that is not there SHALL name the app. An addition that the person left out SHALL have no row. The app SHALL show a command of the engine as text and never run it.

#### Scenario: Several tools for one reason

- **WHEN** the run leaves three tools that Endstate does not install
- **THEN** one row says so, and its button opens the three names

#### Scenario: A tool that Endstate never installs was not asked for

- **WHEN** the look says `by_hand` for a tool, and the run says `not_asked`
- **THEN** the result has the reason of the look

#### Scenario: Only an extension failed

- **WHEN** the outcome is `partial` and every app and setting is done
- **THEN** the title says that not everything is done, and the row names the extension

### Requirement: The result names what stayed off

An addition that the person left out, or whose app stayed out, SHALL have its name and the reason behind a line of the result that is not under “Left for you”. An addition that the run asked for SHALL count as done only when it is here.

#### Scenario: A tool without a tick

- **WHEN** the run ends, and the person had not taken a tool
- **THEN** the result says its name and that it stayed off, and its button opens the reason

#### Scenario: A second try of an app

- **WHEN** a second try installs the app that failed, and a tool that the first run asked for is still not here
- **THEN** the setup is not called done

### Requirement: A save says which extensions and tools it has

The save page SHALL say the number of extensions on the card of their editor. The receipt of a file without a password SHALL say the number of extensions and tools in it. What a list did not give, and what a save does not hold, SHALL be a note like every other note of a save.

#### Scenario: A receipt

- **WHEN** a file without a password has extensions and tools
- **THEN** the receipt says how many beside the number of apps

#### Scenario: A list could not be read

- **WHEN** capture reports `additions_unread`
- **THEN** a note says that extensions or tools are missing from the save
- **AND** the title says that not everything was saved

### Requirement: A file without a password that names what the person added is to be kept private

When a file without a password names extensions or tools, the receipt SHALL say so where it says how the file opens, and SHALL ask to keep the file private. It SHALL name only the kinds that are there. For a file with a password it SHALL say nothing of this.

#### Scenario: A file without a password

- **WHEN** a person saves extensions and tools without a password
- **THEN** the line about how the file opens says that the file names them, and asks to keep it private

#### Scenario: A file with a password

- **WHEN** a person saves extensions and tools with a password
- **THEN** nothing on the receipt asks to keep the file private

### Requirement: Undo takes them back

The page before an undo SHALL name the extensions and tools that leave, and those that stay with the reason. The result SHALL say what left, and SHALL name what stays or came back. Where the app can undo a run, a run that added only extensions and tools SHALL have an undo. Where it cannot, as on Windows, the result SHALL say that they stay, and the page before the run SHALL say it once for the kinds that are chosen. The history SHALL name them in the setup that added them.

#### Scenario: A run that added only tools

- **WHEN** every app was here, and a tool came
- **THEN** the result offers the undo

#### Scenario: Windows

- **WHEN** a run on Windows added tools
- **THEN** the result says that the extensions and tools stay

#### Scenario: Before a setup on Windows

- **WHEN** apps and extensions are chosen on Windows, and no tool is
- **THEN** the page says that an undo leaves apps and extensions here, and does not name tools

#### Scenario: A tool has another version now

- **WHEN** the undo leaves a tool with the reason `another_version`
- **THEN** the result names it and says why it stays
