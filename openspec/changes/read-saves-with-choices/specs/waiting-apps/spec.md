## ADDED Requirements

### Requirement: An app that waits is told as a doubt

An app with the change `may_be_left_out` SHALL be told as one that waits because it can be a program that the person left out. The GUI SHALL name that program when the engine names it. The GUI SHALL NOT say that the person left the waiting app out.

#### Scenario: One app waits after a save
- **WHEN** the kept save has an app in `notSaved[]` with `may_be_left_out` and the title of a program
- **THEN** the result names the app, says that it is not in this save for now, and names the program that it can be

#### Scenario: Many apps wait after a save
- **WHEN** more than three apps wait
- **THEN** the result says how many wait and why, in one line

#### Scenario: A save of the history has an app that waits
- **WHEN** going back to a save would make an app wait
- **THEN** the app stands in a group of its own, and not with the apps that the person left out

### Requirement: A run says that an app waits

The GUI SHALL say in its own words that an app of the setup waits and that the run does not install it, without a code. While the engine names the apps only in its sentence, the GUI SHALL NOT show these names in the note.

#### Scenario: A setup with a waiting app is looked at
- **WHEN** the engine answers with `apps_wait`
- **THEN** the note says that at least one app waits, why, and that the run does not install it

#### Scenario: The name of a waiting app is a sentence
- **WHEN** the setup calls a waiting app by a text that reads as an instruction
- **THEN** no part of that text stands in the note
