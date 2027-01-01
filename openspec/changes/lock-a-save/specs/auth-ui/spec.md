## ADDED Requirements

### Requirement: A recovery key is found beside a line of a person

A file SHALL hold a recovery key when all of its text without the lines that begin with "#" is 24 words of small English letters, with 3 to 8 letters each, or when exactly one of its lines is that. Any other text SHALL NOT be shown or kept as a key. The page that shows the key and the start of the app, which keeps the file of a key, SHALL have the same rule.

#### Scenario: A person wrote a line of their own
- **GIVEN** the engine's file with a recovery key, and a line in it that a person wrote without "#"
- **WHEN** the app reads the file
- **THEN** the page shows the 24 words of the key, and not that the key is lost

#### Scenario: Nobody can tell which words are the key
- **WHEN** two lines of the file could be the key, or a word has a number, a large letter or another length
- **THEN** the file holds no key, and the page says that it is damaged

### Requirement: The text copy of a recovery key has the warning of the engine

The copy of a recovery key as a text SHALL say that anyone with it can reset the password and read the saves, in the same words as the file of the engine.

#### Scenario: A person saves the key as a text
- **WHEN** the person presses "Save to file"
- **THEN** the file has the line "# Anyone with this phrase can reset your passphrase and decrypt your data."
- **AND** the whole text is still taken as the recovery key for a new password
