## MODIFIED Requirements

### Requirement: The run takes only what the person chose

Where the GUI asks first, nothing SHALL be updated before the person presses a button of that page. With nothing to answer, the press that chose the apps SHALL start the run, because it is the command. A preview alone SHALL start nothing. The run SHALL update only apps with the status `to_update`. The file for `--from` SHALL hold the rows of the last answer of `updates` as the engine sent them.

#### Scenario: Some apps stay

- **GIVEN** a question with two apps that will be updated and one that stays
- **WHEN** the person presses "Update 2 apps"
- **THEN** the run gets the rows of the two apps only

#### Scenario: Only the apps that do not ask

- **GIVEN** a question about three apps, and the system can ask about two of them
- **WHEN** the person presses "Only the other one"
- **THEN** the run gets the row of this app only

#### Scenario: Nothing to answer

- **GIVEN** a dry run that will update all of its apps, with one window that asks and no word about an app
- **WHEN** it ends
- **THEN** the run starts without another press

### Requirement: The person sees what will happen before the run

A press on an update button SHALL run `install-updates` with `--dry-run`. The GUI SHALL ask the person first when the system will ask more than once, when no app can be updated, when an app stays as it is, or when the engine has a `message` about one. The question SHALL mark the apps that the system can ask about, say how often it asks without a promise, because a window can stay away or come again, and give the reason for each app that stays. An app with the status `present` SHALL be up to date.

#### Scenario: Questions that may stay away

- **GIVEN** a dry run with two entries in `permission.asks`, one of them with `certain` `false`
- **WHEN** the question opens
- **THEN** it says "Windows usually asks for your yes 2 times"

#### Scenario: One question

- **GIVEN** a dry run on Windows with one entry in `permission.asks`, and another reason to ask the person first
- **WHEN** the question opens
- **THEN** it says "Windows usually asks for your yes once"
- **AND** with `certain` `false` it says "Windows may ask for your yes"

#### Scenario: Homebrew on a Mac

- **GIVEN** a dry run of apps from Homebrew, which asks for a password and not for a yes
- **WHEN** the question opens
- **THEN** it names Homebrew and the password of this Mac, and a single question is only one that may come

#### Scenario: An open app

- **GIVEN** a dry run in which one app is `skipped` with `app_open`
- **WHEN** the question opens
- **THEN** a row says that the app is open and stays as it is
- **AND** "Look again" asks the engine once more, and starts nothing

#### Scenario: The preview fails

- **GIVEN** a dry run that fails
- **WHEN** the person presses "Try again"
- **THEN** this counts as a new press to update: the question opens, or the run starts when there is nothing to answer

#### Scenario: The words for an open app

- **GIVEN** an app with `app_open` in the dry run
- **WHEN** the question opens
- **THEN** its row has the words of the GUI, "It is open. Close it, or it stays as it is", and not the `message` of the engine

#### Scenario: An app that can be open

- **GIVEN** a dry run that will update an app, and whose `message` says that Endstate cannot tell whether the app is open
- **WHEN** the question opens
- **THEN** a row has this message, because an installer can close an open app

#### Scenario: An app that waits for a restart

- **GIVEN** a dry run in which one app is `failed` with `reboot_required`
- **WHEN** the question opens
- **THEN** a row has the app, with the message of the engine
- **AND** no button checks it again, because only a restart helps

#### Scenario: Leave before the answer

- **GIVEN** a dry run that has not ended
- **WHEN** the person presses Escape and then updates another app
- **THEN** only the other app can be updated

#### Scenario: Nothing can be updated

- **WHEN** no app of the dry run has the status `to_update`
- **THEN** the title says so, and there is no button to update

### Requirement: A question of the system is named

When the engine sends `waiting` with `for` `permission`, the screen SHALL name the app that is updated and say that the system may ask for a yes, or Homebrew for the password of this Mac. This SHALL stand until the app ends or the next app begins, because the window can open after the work on the app began. The engine sends no event for the answer of the person, so the screen SHALL NOT say that it waits for one or that the app needs one. The screen SHALL NOT draw a window of the system.

#### Scenario: Before and after the yes

- **GIVEN** a question about an app
- **WHEN** the person says yes in the window of the system and the installer goes on
- **THEN** the card below the apps still holds: the app is updated, and the system may ask

#### Scenario: The work begins before the window opens

- **GIVEN** a question about an app
- **WHEN** the engine sends the status `updating` for this app
- **THEN** the question stays

### Requirement: Each sentence about an app follows from a word of the engine

What the result says about an app SHALL follow from `status`, `reason`, `rebootRequired`, `newVersionPresent`, `checkApp` and `canRetry` alone. The GUI SHALL show the versions as they came and SHALL NOT compare them, because one version can have two texts. An app with a word that the GUI does not know SHALL get a careful sentence and no claim. A test SHALL hold every pair of `status` and `reason` of the contract to this, also when only the event arrived.

#### Scenario: One version with two texts

- **GIVEN** an app that is `failed` with `update_failed` and `canRetry`, with `version` 1.4 and `installedVersion` 1.4.0
- **WHEN** the result opens
- **THEN** it is under "Not updated", with "The update did not work" and the button "Try again"

### Requirement: Each reason has its own words

Before a run, the screen SHALL show the `message` of the engine for an app that has one, except for `app_open` and for `update_by_hand` of Homebrew, which have words of the GUI. After it, that sentence can be over, so each `reason` of the contract SHALL have words of its own in the past tense. For a `reason` that the GUI does not know, the result SHALL show the `message`, and without one, only that Endstate gave no reason. `already_current` SHALL be "Up to date already" and no failure.

#### Scenario: A new word of the engine

- **WHEN** an app is `failed` with a `reason` that the GUI does not know and without a `message`
- **THEN** it is under "Not updated", with "Endstate gave no reason"

#### Scenario: A reason that can be over

- **GIVEN** an app that was open when its turn came, and the `message` "Example Notes is open. Close it and try again."
- **WHEN** the result opens
- **THEN** it says "It was open. Close it and try again."

### Requirement: A person can repeat what did not work

The result SHALL offer to repeat the apps with `canRetry`, with a new file that has only the rows of these apps. It SHALL NOT offer it for `reboot_required`, because a restart also ends the GUI, and not for `update_by_hand`, which ends the same way each time. After a no, the button SHALL be "Ask again" and SHALL ask only about the apps that got a no. The result SHALL then have the new answer for these apps and the old one for the others. No app SHALL be repeated without a press of the person, and none without `canRetry`.

#### Scenario: Ask again

- **GIVEN** a result with two updated apps and one that got a no
- **WHEN** the person presses "Ask again" and the app is updated
- **THEN** the result says that 3 apps were updated

#### Scenario: Ask again later

- **GIVEN** a result with one app that got a no, and an update of it that is still there
- **WHEN** the person presses "Done"
- **THEN** the line on the overview says that 1 app did not get your yes, with "Ask again"
