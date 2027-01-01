## ADDED Requirements

### Requirement: macOS associates `.endstate` with Endstate

The application bundle SHALL declare `.endstate` as its own file type on macOS, so that opening such a file opens Endstate. It SHALL NOT claim `.zip`. An opened file SHALL be imported as on Windows, and a link SHALL keep its own way in.

#### Scenario: A file is opened while Endstate is closed

- **WHEN** the person opens a `.endstate` file in Finder and Endstate does not run
- **THEN** Endstate starts, keeps the file until its page is ready, and imports it once

#### Scenario: A file is opened while Endstate runs

- **WHEN** the person opens a `.endstate` file in Finder and Endstate runs
- **THEN** the window of Endstate comes to the front and imports the file
