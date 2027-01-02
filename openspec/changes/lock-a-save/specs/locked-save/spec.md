## ADDED Requirements

### Requirement: The app offers a password only with an engine that has one

The GUI SHALL offer a password on a save only when `capabilities` names both `lock` and `unlock`. The GUI SHALL NOT write a save without a password when the person asked for one.

#### Scenario: The engine is too old
- **WHEN** a person brings in a file with a password and the engine lacks `lock` or `unlock`
- **THEN** the GUI says that Endstate needs an update
- **AND** the GUI copies and writes nothing

### Requirement: A file with a password is known by its first line

The GUI SHALL know a file with a password by its first line, whatever the name of the file is. This SHALL hold for the file dialog, a drop, a double-click and the list of saves. The GUI SHALL NOT add such a file to the folder of the saves by itself.

#### Scenario: The file has another name
- **WHEN** a person drops a file whose first line is `age-encryption.org/v1` and whose name ends in another way than a save
- **THEN** the GUI treats it as a save with a password

#### Scenario: A file cannot be read
- **WHEN** one of several files cannot be read
- **THEN** the GUI still handles the other files

### Requirement: No readable save stands at the chosen place

For a save with a password, the GUI SHALL capture into its own cache and SHALL let the engine write the locked file to the chosen place. The GUI SHALL NOT copy, move or write the ordinary save there, also not after a failure. The locked file SHALL NOT become the save that the daily save compares with. The engine SHALL get the ordinary capture to keep.

#### Scenario: The lock fails
- **WHEN** `lock` fails, for example because the disk is full
- **THEN** the GUI writes nothing to the chosen place
- **AND** the GUI says what went wrong

#### Scenario: A save without a password
- **WHEN** a person saves without a password
- **THEN** the save goes the way that it went before this change

### Requirement: No save goes into a folder that Endstate empties

Before the engine writes to a chosen place, the GUI SHALL refuse a place in a folder that it empties itself, which are the folder of the captures and those of the opened saves. This SHALL also hold for a save that comes from online.

#### Scenario: A place that Endstate empties
- **WHEN** a person chooses a place in the folder of the captures or in an opened save
- **THEN** nothing is written there, and the GUI says why

### Requirement: A capture stays only while a page holds it

The GUI SHALL remove a readable capture when the person leaves the page of the save, when a new look or the capture of a new choice replaces it, and when the app ends, also after a failed lock. What is left after a crash SHALL go at the next start. The GUI SHALL NOT remove one that a page still offers, or that a run still reads. At the end of the app, the GUI SHALL remove only files with the name of a capture, and SHALL follow no link.

#### Scenario: The person goes back and leaves
- **WHEN** a person goes back from a saved file to the apps, and then leaves the page
- **THEN** the capture can serve another file until the person leaves, and then it is gone

#### Scenario: A lock failed
- **WHEN** a lock failed and the person leaves the page
- **THEN** the capture is gone

#### Scenario: The person leaves while the look runs
- **WHEN** a person leaves the page before the look has ended
- **THEN** the look goes on, and its capture waits for the person to come back
- **AND** the capture goes when the app ends

#### Scenario: The app ends during a look for a save
- **WHEN** the app ends before the engine wrote the capture
- **THEN** the engine finds no place for it, and no capture is written after the app is gone

#### Scenario: A save without the files that it only keeps goes online too
- **GIVEN** a person saved without the files that a setup does not bring back, so the engine captured once more
- **WHEN** the person copies that save to Endstate Cloud, also more than once
- **THEN** each copy finds its capture, and the capture goes when the person leaves

#### Scenario: The app ends during an upload or the kept save
- **WHEN** the app ends, and an upload or `saves keep` still reads a capture after the short wait
- **THEN** that capture stays until the next start, because that run goes on and needs it

### Requirement: The readable copy of an opened save does not stay unnoticed

The GUI SHALL open a file with a password into a folder of its own in the local data of the app, and never in a folder that roams or synchronises. The GUI SHALL remove that folder when the person leaves the save, and SHALL try again at the next start. Before the first run that changes the computer, the GUI SHALL mark the folder, and SHALL NOT start the run when that fails. A marked folder SHALL stay until the person removes it. The GUI SHALL be able to say where each such folder is.

#### Scenario: No setup began
- **WHEN** a person opens a save, looks at it and goes back
- **THEN** the folder is gone

#### Scenario: A setup began
- **WHEN** a setup from an opened save began
- **THEN** the folder stays after the person leaves the save and after the next start

#### Scenario: A folder cannot be removed
- **WHEN** a folder cannot be removed at the start of the app
- **THEN** the GUI names it and still removes the others

### Requirement: No readable copy of a look outlives the app

The part of the app behind the window SHALL remove each folder of an opened save whose setup did not begin when the app ends, and it SHALL NOT depend on the page for that. The page before a setup SHALL say that a copy without a password is in Endstate's own folder, and after what it goes.

#### Scenario: The app ends
- **WHEN** the app is closed, or starts again for an update, while a save without a setup is open
- **THEN** the app waits a short time for the runs of the engine that use the folder, and then removes it
- **AND** a look that takes longer is not stopped: it comes to its end without the app and removes what it unpacked
- **AND** on Windows, when such a look still reads the copy after the wait, the copy cannot be removed and stays in the app's own folder until the next start
- **AND** a folder whose setup began stays
- **AND** after a crash the next start removes the folder

#### Scenario: The app ends during a lock or an opening
- **WHEN** the app ends while `lock` or `unlock` runs
- **THEN** the app asks the engine to stop, so that the engine removes its unfinished file, and kills it only when it does not stop in a short time
- **AND** when that lock was to replace an older file, its new file is removed and the older one stays
- **AND** when the lock ended well just before the app did, the new file can stay beside the older one: both are whole, and the new one needs its password
- **AND** no other file goes, also not one with a similar name

#### Scenario: A locked file took its place
- **WHEN** a lock ended well and the app ends later
- **THEN** the app removes none of the files at the chosen place

### Requirement: The password stays in memory

The GUI SHALL give a password to the engine on standard input only. The GUI SHALL NOT write it to a log, an error, a store, a file, an argument, an environment variable or a history.

#### Scenario: The engine fails
- **WHEN** `lock` or `unlock` fails
- **THEN** what the GUI shows and logs does not hold the password

#### Scenario: The person leaves the page
- **WHEN** a person goes back, goes to another part of the app, or the save is there
- **THEN** the password is gone, and the fields are empty the next time
- **AND** "Try again" after that asks for the password

### Requirement: The app asks for a password before it writes a file

With an engine that can lock, the GUI SHALL show a page that suggests a password after a person presses Save and before anything is written. It SHALL say what anyone who gets the file can read without one, and with extensions or tools in the save this SHALL name the kinds that are there. One press SHALL go on without a password. The page SHALL NOT come for the kept save, the daily save or an online backup. Without an engine that can lock, no screen of the save SHALL offer a password.

#### Scenario: A person goes on without a password
- **GIVEN** the folder of the saves lies on the own disk
- **WHEN** a person presses "Save without a password" for a file on this computer
- **THEN** the GUI writes the file, and remembers only that the answer was no
- **AND** the next save to this computer skips the page, says "No password, as last time", and has a button that leads to the page

#### Scenario: The save names extensions and tools
- **WHEN** the save has the settings of 2 apps, extensions and tools
- **THEN** the page says that anyone who gets the file can read the settings of 2 apps and the names of the extensions and tools
- **AND** the page does not name them for a save that has none

#### Scenario: The file goes to another place
- **WHEN** the person chose another folder
- **THEN** the page comes each time, and the answer is not remembered

#### Scenario: The engine found a login
- **WHEN** the settings that go into the file have a login that the engine found
- **THEN** the page comes, also after an earlier no, and names the app above the file
- **AND** the person can leave the settings of that app out, and nothing is written before the engine looked again

#### Scenario: A press too early
- **WHEN** the person presses "Lock and save" and a field needs something
- **THEN** nothing is written, the focus is in that field, and the reason stands below it and is announced

#### Scenario: Nobody knows of every login
- **WHEN** a person asks whether a login is in the file
- **THEN** the GUI names where the engine found one and where it cannot tell
- **AND** it does not say that there is none

### Requirement: A no counts only on the own disk

An earlier no SHALL count only while the folder of the saves is known to lie on the own disk of this computer. The GUI SHALL look at the folder itself and at where links in its path lead, and SHALL do so again when the folder changes. A network share, another drive, a folder of a service that copies files and a folder that the GUI cannot judge SHALL count as leaving the computer.

#### Scenario: The folder moves after a no
- **GIVEN** a person said no for a folder on the own disk
- **WHEN** the folder of the saves is now one in OneDrive, on a stick or on a network share, also by a link
- **THEN** the page comes again, also for "Try again" after a save that failed
- **AND** a no there is not remembered

#### Scenario: A service that the app cannot know
- **WHEN** a service copies an ordinary folder, for example the Documents folder that a Mac copies to iCloud, or has a folder of another name
- **THEN** the path does not show it, and an earlier no still counts there

### Requirement: A file is called locked only when it is

The name of a file SHALL get the end " (locked)" only for a file with a password, and only after the person chose one. The GUI SHALL ask about a name that is taken after that choice. The page after a save SHALL say that the file is locked only after the engine locked and checked it. That page SHALL name the first release of Endstate that opens such a file, and a save without a password that it knows of in the same folder.

#### Scenario: The name has the end already
- **WHEN** a person types a name with the end " (locked)" and saves to this computer without a password
- **THEN** the name of the file does not have the end

#### Scenario: The checks are on
- **WHEN** the scheduled checks are on and a file is locked
- **THEN** the page says that the checks do not use this file
- **AND** a locked file never takes the place of the file that they use

#### Scenario: Another way to the file of the checks
- **GIVEN** the scheduled checks are on
- **WHEN** a person chooses the file that they use by a typed name, in the window of the system, with "Replace it", in large letters where the system takes them for the same, or through a link
- **THEN** nothing is written, and the page says that the scheduled checks use this file and asks for another name

### Requirement: No file keeps a login without a word

The page after a save SHALL name each file without a password that this page wrote since the app started, in which the engine found a login, and which is still there. It SHALL offer to delete one in the folder of the saves, and to show one in another folder. The GUI SHALL ask before it deletes. When the scheduled checks are on and use that file, the question SHALL say that they go off with it, and the GUI SHALL turn them off only after the file is gone.

#### Scenario: The person leaves the login out of a second file
- **GIVEN** a save without a password that has a login in it
- **WHEN** the person presses "Leave its settings out" and saves again under another name
- **THEN** the page has the row "Still there" with the name of the first file, "with a login in it", and "Delete it"
- **AND** the row is gone after the person deleted that file

#### Scenario: The second file takes the place of the first
- **WHEN** the person saves without the login in the place of the first file
- **THEN** the page has no such row

#### Scenario: The scheduled checks use the first file
- **GIVEN** the scheduled checks are on and use the file with the login
- **WHEN** the person presses "Delete it" and says yes
- **THEN** the file is deleted and the checks are off, and the question said both before

#### Scenario: The file cannot be deleted
- **WHEN** the system refuses to delete the file
- **THEN** a message says why, the row stays, and the checks stay on

### Requirement: The old file stays until the new one is locked

When a person replaces a file by one with a password, the GUI SHALL let the engine lock the save under a new name in the same folder. Only then SHALL it put the new file in the place of the old one, in one rename. The GUI SHALL NOT rename a file that is not locked.

#### Scenario: A step fails
- **WHEN** the lock, the check or the rename fails
- **THEN** the old file is there as it was, and the page says that the file was not saved

### Requirement: A lock that ends without an answer has a way on

When the engine ends without an answer, the GUI SHALL say that it stopped before it was done and that too little memory is often the reason. The GUI SHALL NOT claim a cause that it does not know. It SHALL offer to try again with the same password and to save without one. That answer SHALL NOT count as a no for the next save.

#### Scenario: The engine gave no answer
- **WHEN** `lock` ends without an answer
- **THEN** nothing is at the chosen place
- **AND** a file that the person then saves without a password has a name without " (locked)"
