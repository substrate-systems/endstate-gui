## ADDED Requirements

### Requirement: Deleting a profile removes what the profile owns

Deleting a profile SHALL remove the folder that an imported bundle owns, or a loose manifest and its metadata file. The delete SHALL resolve real paths and SHALL refuse a path that leaves the setups folder, links included. It SHALL NOT remove the setups folder itself.

#### Scenario: Imported bundle
- **WHEN** a person deletes a profile that arrived as a bundle
- **THEN** the bundle's folder and its files are gone
- **AND** other profiles are untouched

#### Scenario: Path outside the setups folder
- **WHEN** a delete names a manifest that resolves outside the setups folder
- **THEN** the delete is refused and nothing is removed
