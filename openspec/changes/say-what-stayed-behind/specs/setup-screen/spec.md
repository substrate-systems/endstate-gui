## ADDED Requirements

### Requirement: The list says what comes differently

The setup preview and result SHALL show which apps are replacements and which come with less, as the engine reports in the actions for that screen. A separate line below the heading and the outcome summary SHALL count each difference once per displayed app. An app can count towards both.

#### Scenario: Another app comes in its place

- **WHEN** the action the setup will install or has installed has a chosen alternative with outcome `stand_in`
- **THEN** its row says “in place of” and the original app's name when the engine can name it
- **AND** the icon tile shows that label when there is no more urgent label
- **AND** the row and icon use “replacement app” when the name is unavailable

#### Scenario: Some of an app is missing or different

- **WHEN** an app will come or came and the engine reports outcome `partial` or gives `facts.lose` for what comes
- **THEN** its row says that it comes with less, using hypothetical words for an install that has not run
- **AND** its card shows the engine's reason when supplied, using the facts of the chosen suggestion and formatting any commands
- **AND** the count says “come with less” before a run and “came with less” after a run, with “comes with less” for one app before a run

#### Scenario: The run did not bring the app

- **WHEN** the final answer records no successful install or app present for an action
- **THEN** the result SHALL NOT show a replacement or loss based on the preview alone

### Requirement: The result says what a person needs to move separately

After a real setup of multiple apps from a file in the local save history, the result SHALL tell the person to move their documents, photos, mail, browser bookmarks, browser passwords and app licences themselves. It SHALL tell them to keep the old computer until they have checked the new one.

#### Scenario: A try, a single app or a setup from another person

- **WHEN** a result is from a try, covers only one app or uses a file outside the local save history
- **THEN** the result leaves out the personal data reminder

#### Scenario: The settings switch was available and stayed off

- **WHEN** a real setup ran with the “Bring the settings” switch off and the preview offered it
- **THEN** the result says “The settings stayed off. To bring them, set up again with “Bring the settings” on.”

#### Scenario: A try leaves the settings off

- **WHEN** a try runs with the offered “Bring the settings” switch off
- **THEN** its settings line says “The settings stayed off” once
