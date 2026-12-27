## ADDED Requirements

### Requirement: Undo can close with an app left installed

The engine sends `package_left` when it cannot tell whether the setup installed an app. The Undo preview and result SHALL display the engine's message for each `package_left` warning. When the run knows the app's display name for the warning's package reference, the message SHALL use that name in quotation marks. Otherwise, the engine's sentence stands. A successful rollback with no unfinished work SHALL close the apps part when this warning is its only reason for keeping an app.

#### Scenario: The undo preview names an app that will stay

- **WHEN** the preview returns `package_left` beside a package generation to return to
- **THEN** the preview gives the reason the app stays and says that the other packages return to their earlier state

#### Scenario: Undo removes one app and leaves another

- **WHEN** rollback succeeds, names an app it removed and returns `package_left`
- **THEN** the result says “Partly undone”, shows the message and offers no retry for the closed apps part

#### Scenario: Undo leaves all apps

- **WHEN** rollback succeeds with `package_left` and reports no work going back
- **THEN** the result says “Nothing was undone”, shows the message and closes the apps part
