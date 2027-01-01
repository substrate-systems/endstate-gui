## MODIFIED Requirements

### Requirement: An undo belongs to one run

An undo page SHALL belong to one run of the engine, and its offer, title and rows SHALL come from the engine's answers about that run alone. The result of a setup with one run SHALL offer the undo of that run. The result of a setup with more runs, or with a run that gave no answer, SHALL lead to Undo changes instead. No sentence about an undo SHALL count the runs of a setup or say that nothing more of it is left.

#### Scenario: A setup with one run

- **WHEN** the user chooses the undo on the result of a setup with one run whose ID is known
- **THEN** the GUI shows the undo of that run and of no other
- **AND** before the undo, "Cancel" and Back go to the result
- **AND** after an undo that changed something, "Done" goes to the result and the page has no Back
- **AND** when the page undoes only settings, Back stays as long as some of them can still go back

#### Scenario: A setup with more than one run

- **WHEN** a setup ran again, also when that run failed
- **THEN** the button on its result is "Undo changes" and opens the page that looks at every setup
- **AND** "Done" after an undo there looks again, and goes to the result when the engine names nothing more of this setup

#### Scenario: A run without an answer

- **WHEN** a run of the setup ends without an answer, and the result of a run before it is on screen
- **THEN** the result says that this may no longer be true, and its button is "Undo changes"
- **AND** the GUI does not search for that run

#### Scenario: A result after an undo

- **WHEN** a live undo was started since a result, and the result is on screen again
- **THEN** it says once that an undo was started, that the result may no longer be true, and that Undo changes shows what can still go back
- **AND** it offers no undo of its own
- **AND** this holds whatever came of the undo: done, refused, ended without a change, or its answer lost
- **AND** a look or a preview alone changes nothing on the result

#### Scenario: Undo changes from the page with the saves

- **WHEN** the user opens Undo changes from the page with the saves and an undo ends
- **THEN** "Done" goes back to that page

#### Scenario: A new choice after a run

- **WHEN** the user makes a new choice after a run and goes back before the next run
- **THEN** the result of the run is on screen again, with its undo

#### Scenario: The next run gives no answer

- **WHEN** the user makes a new choice after a run, the next run ends without an answer, and the user goes back
- **THEN** the result of the first run is on screen again, and its button is "Undo changes"

#### Scenario: A look or a run without a result of its own

- **WHEN** a look or a run starts from a result, by whichever button, and ends without a result of its own, also because the setup file changed
- **THEN** Back leads to the result that was there before
- **AND** a preview run counts as a look, because it did nothing

#### Scenario: An undo over a review that covers a result

- **WHEN** the user opens the undo from the command palette while a review covers a result, and a live undo ends
- **THEN** "Done" goes to that result
