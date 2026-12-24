## MODIFIED Requirements

### Requirement: Command warnings remain engine-authored

The GUI SHALL treat each command warning as presentation data from the engine. It SHALL NOT infer package equivalence, perform fuzzy or normalized matching, correlate warnings with items, deduplicate warnings, reroute entries, select a preferred driver, rewrite warning messages, or mutate command outcomes from warning content. The scenarios name the one exception.

#### Scenario: Possible duplicate crosses package drivers
- **WHEN** the engine reports `possible_duplicate` for entries routed to Chocolatey and winget
- **THEN** the GUI displays the engine-authored advisory
- **AND** makes no independent decision about whether the entries are the same product
- **AND** does not choose, remove, or reroute either entry

#### Scenario: Repeated and unknown warnings
- **WHEN** the engine reports repeated warnings or a warning with an unfamiliar code
- **THEN** the GUI preserves every message without client-side mapping or suppression

#### Scenario: General warning about files outside app settings
- **WHEN** the engine reports `restore_entries_not_selected` without `moduleId`
- **THEN** the GUI replaces the command-line advice with the name of its checkbox, as `command-warning-presentation` defines it
- **AND** the app names in the message come from the `restoreEntries` rows of the same result, without the modules that have their own warning of this code
- **AND** it changes no outcome, count or selection
