## ADDED Requirements

### Requirement: The panel says why there is no daily run

With "Keep it up to date" on, the panel "Daily check" SHALL say when `daily.registered` is `false`, why, that Endstate saves only when this screen opens, and what the person can do. Each reason that the engine documents SHALL have words of its own. The remedy of the engine SHALL stand there unless it is a command for a terminal. An unknown reason SHALL be said as a daily run that is not set up.

#### Scenario: The daily run of another account
- **WHEN** the reason is `OTHER_ACCOUNT`
- **THEN** the panel says that the daily run belongs to another account of this computer, and to turn it off there first

#### Scenario: Windows cannot say whose it is
- **WHEN** the reason is `ACCOUNT_UNKNOWN`
- **THEN** the panel says so, that Endstate leaves it as it is, and what helps

#### Scenario: Something else has the name
- **WHEN** the reason is `OWNERSHIP_CONFLICT`
- **THEN** the panel says that Endstate leaves it as it is, and shows the remedy of the engine

#### Scenario: Its folder is away
- **WHEN** the reason is `STATE_DIRECTORY_UNAVAILABLE`
- **THEN** the panel says to connect the drive, or to turn the switch off and on again

#### Scenario: The person turned it off, and it stayed
- **WHEN** the switch is off, and `daily` has `registered` `true` with a reason
- **THEN** the panel says that the daily run could not be changed and that it saves no changes

### Requirement: Nobody guesses about a daily run

Without `daily.registered` the panel SHALL say neither that there is a daily run nor that there is none. It SHALL ask again when the person opens the panel.

#### Scenario: The system did not answer in time
- **WHEN** the reason is `NOT_KNOWN`
- **THEN** the panel says that Endstate could not find out, without a warning sign
- **AND** the next time that the person opens it, the app runs `schedule status` again
