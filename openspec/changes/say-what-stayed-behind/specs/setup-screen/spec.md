## ADDED Requirements

### Requirement: The list says what comes differently

The setup preview and result SHALL show which apps are replacements and which come with less, as the engine reports in the actions for that screen. The heading SHALL count each difference once per displayed app. An app can count towards both.

#### Scenario: Another app comes in its place

- **WHEN** the action the setup will install or has installed has a chosen alternative with outcome `stand_in`
- **THEN** its row says “in place of” and the original app's name when the engine can name it
- **AND** the row says “replacement app” when the name is unavailable

#### Scenario: Some of an app is missing or different

- **WHEN** an app will come or came and the engine reports outcome `partial` or gives `facts.lose` for what comes
- **THEN** its row says that it comes with less, using hypothetical words for an install that has not run
- **AND** its card shows the engine's reason when supplied, taking the facts of the chosen suggestion when there is one

#### Scenario: The run did not bring the app

- **WHEN** the final answer records no successful install or app present for an action
- **THEN** the result SHALL NOT show a replacement or loss based on the preview alone

### Requirement: The result says what a person needs to move separately

The setup result SHALL say that an app setup does not move personal documents, photos, mail, browser bookmarks, browser passwords or app licences. It SHALL tell the person to keep the old computer until they have checked the new one.

#### Scenario: The settings switch was available and stayed off

- **WHEN** a real setup ran with the “Bring the settings” switch off and the preview offered it
- **THEN** the result names that switch and says to turn it on before setting up again
