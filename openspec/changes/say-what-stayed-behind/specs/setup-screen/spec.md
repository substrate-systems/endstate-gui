## ADDED Requirements

### Requirement: The list says what comes differently

The setup preview and result SHALL show which apps are replacements and which come without something the original had, as the engine reports in the actions for that screen. The line below the heading SHALL count each difference once per displayed app. An app can count towards both.

#### Scenario: Another app comes in its place

- **WHEN** the action the setup will install or has installed has a chosen alternative with outcome `stand_in`
- **THEN** its row says “in place of” and the original app's name when the engine can name it
- **AND** an icon with a name shows that label under it when there is no more urgent label, and an icon without a name has it in its tip
- **AND** the row and icon use “replacement app” when the name is unavailable

#### Scenario: Some of an app is missing or different

- **WHEN** an app will come or came and the engine reports outcome `partial` or gives `facts.lose` for what comes
- **THEN** its row says that it comes without something the original had, using hypothetical words for an install that has not run
- **AND** its card shows the engine's reason when supplied, using the facts of the chosen suggestion and formatting any commands
- **AND** the count says how many lack something that the old one had
- **AND** an app that waits for the one-time setup counts, because the same run brings it

#### Scenario: The run did not bring the app

- **WHEN** the final answer records no successful install or app present for an action
- **THEN** the result SHALL NOT show a replacement or loss based on the preview alone

### Requirement: The result says what a person needs to move separately

After every real setup of more than one app, wherever its save came from, the result SHALL say above the list of what is left that a save has no documents, photos, mail, browser bookmarks, browser passwords and app licences, that they are to be copied before the old computer is erased, and that apps need a new sign-in.

#### Scenario: A save from another computer

- **WHEN** a real setup of two apps used a save that another computer made
- **THEN** the result shows the reminder

#### Scenario: A try or a single app

- **WHEN** a result is from a try or covers only one app
- **THEN** the result leaves out the personal data reminder

#### Scenario: The settings switch was available and stayed off

- **WHEN** a real setup ran with the “Bring the settings” switch off and the preview offered it
- **THEN** the result says “The settings stayed off. To bring them, set up again with “Bring the settings” on.”

#### Scenario: A try leaves the settings off

- **WHEN** a try runs with the offered “Bring the settings” switch off
- **THEN** its settings line says “The settings stayed off” once

### Requirement: What a person must look at before they use an app is in sight

When the engine sends the warning `settings_need_a_look`, the screen SHALL show its sentence beside the icon and the name of its app, before the setup and on the result. It SHALL stand in the list of what is left for the person, first, and SHALL NOT be one of the counted notes or wait behind a button.

#### Scenario: The settings of an app can do harm
- **GIVEN** the person ticked settings about which the engine sends such a sentence
- **WHEN** the setup is on the screen, and when its result is
- **THEN** the sentence stands there in full, once, with the app
- **AND** it stays there after a second try of another app

#### Scenario: Several apps need a look
- **WHEN** the engine sends such a sentence for three apps
- **THEN** three rows are in sight, and no count of notes has them

#### Scenario: The settings stay in the save
- **WHEN** the settings are off, or the person turned those of the app off
- **THEN** the screen before the setup has no such row
