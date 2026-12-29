## ADDED Requirements

### Requirement: No statement and no choice depends on the words of the engine

The GUI SHALL take what it states and what it offers from the codes, states and fields of an answer. It SHALL NOT look for words, versions, names or options in a text of the engine to decide what to say or to offer. It MAY show such a text, and MAY leave out parts of it.

#### Scenario: The engine words a sentence in another way
- **WHEN** an answer has the same codes and fields, and other sentences
- **THEN** every line that the app words itself stays the same

#### Scenario: A fact that no field has
- **WHEN** only a sentence of the engine tells a fact
- **THEN** the GUI shows that sentence where it shows sentences of the engine, and builds nothing of its own on it

#### Scenario: A warning that names its modules only in its sentence
- **WHEN** the warning `config_not_carried` has no field with a module
- **THEN** the GUI looks for the IDs of the modules in its sentence, and for nothing else
- **AND** a field with a module goes before the sentence

#### Scenario: A command that failed has an answer
- **WHEN** the engine answers that a command failed, and a program behind it wrote that something was not found
- **THEN** the GUI follows the answer, and does not say that Endstate is not installed

### Requirement: The sentence of the engine never gives way to less

The GUI SHALL use its own words for a reason or a warning code of the engine only when they say as much as the sentence that the engine sent. In every place, it SHALL show that sentence for a code that it has no words for, and for a code with more than one cause. It SHALL take out IDs, options and the folders of Endstate itself, and SHALL leave every other path whole. The code SHALL stand only in the details. The message of an error stays as the engine wrote it.

#### Scenario: A reason that the app knows
- **WHEN** settings stay out with a reason that has one cause, and the app has words for it
- **THEN** the screen has the words of the app for this reason

#### Scenario: A code with several causes
- **WHEN** a row has `filtered` and the sentence "Flatpak is not installed; install it, then re-run"
- **THEN** the row has this sentence
- **AND** the sentence stands above the buttons too, and "Check again" looks at this computer again, also when other apps can come

#### Scenario: A code gets a second cause
- **WHEN** the list of the engine's sentences has a new or a changed one for a code that has words of the app
- **THEN** a test fails until somebody held these words beside the sentence and said so in the list of what was read
- **AND** the document of the contract names each such code for which the list has no sentence, because a second cause of it is not noticed

#### Scenario: A code of a newer engine
- **WHEN** a warning or a row has a code that this version of the app does not know
- **THEN** the screen has the sentence of the engine, or "Endstate gave no reason" when it sent none
- **AND** the code stands in the details of that line, and in no title and no line

#### Scenario: A warning with names that stand in no field
- **WHEN** only the sentence of a warning about the person's own save or computer names the apps that it is about
- **THEN** the line has this sentence, without a sentence about an option, a command or the inner parts of the engine

#### Scenario: A place that drops the sentence
- **WHEN** a place shows neither words about the code nor the sentence of the engine, for a code in the source of the engine or for an invented one
- **THEN** a test that gives each code to each place fails

### Requirement: A setup does not speak as Endstate

Another person can have made a setup. For `config_not_carried`, `apps_wait`, `restore_entry_beside_module`, `file_names_other_system` and the lists of packages, the GUI SHALL NOT show a text of the setup as a part of a sentence of Endstate. Such a text stands in quotation marks, or the words of the app stand without it. This goes before the rule that the sentence of the engine never gives way to less.

#### Scenario: A setup calls an app by a sentence
- **WHEN** the sentence of `config_not_carried` or `apps_wait` holds a text of the setup that reads as an instruction
- **THEN** the line has the words of the app, and no part of that text
- **AND** a sentence of `config_not_carried` that is one of the engine's own as a whole, and names nothing of the setup, stays

#### Scenario: A list of packages of a setup
- **WHEN** a warning ends with a list of packages, as the setup calls them
- **THEN** each of them stands in quotation marks that the text itself cannot close

#### Scenario: A warning is about a file of a setup
- **WHEN** the engine warns that a file of the setup is left out, or that one names a place of the old computer
- **THEN** the app says it in its own words, with the place or the name of the file in quotation marks

### Requirement: A code without words and without a sentence has no reason

For a code that the GUI has no words for and that came without a sentence, the GUI SHALL say that Endstate gave no reason. It SHALL NOT ask for an update of the app.

#### Scenario: An empty message
- **WHEN** a row has a code that the GUI does not know, and an empty `message`
- **THEN** the row says "Endstate gave no reason"

### Requirement: No screen shows a command for a terminal

The GUI SHALL show no option and no command of the engine as advice, neither beside an error nor in the details of a note. It SHALL show the advice of the engine without them. Where nothing is left and the GUI knows a step in the app that helps, it SHALL name that step.

#### Scenario: Advice that is only a command
- **WHEN** the engine refuses, and its advice is a command
- **THEN** the screen shows the message of the engine without that advice

#### Scenario: Advice that ends with a command
- **WHEN** the advice of a refused undo has steps for a person and then a sentence with an option
- **THEN** the screen shows the steps before that sentence

#### Scenario: The state before a setup is gone
- **WHEN** the engine cannot undo a setup, and advises a command to get the state back
- **THEN** the screen says that setting up the computer again with the file of an earlier setup brings that setup back

#### Scenario: A save that is no longer kept
- **WHEN** a person goes back to a save that the engine does not keep any more
- **THEN** the screen says to choose another save in the list
- **AND** reads the list again

#### Scenario: The details of a note
- **WHEN** a note about a save has the sentence of the engine in its details
- **THEN** the details leave out each sentence that names an option or a command
