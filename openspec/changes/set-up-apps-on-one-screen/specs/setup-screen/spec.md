## ADDED Requirements

### Requirement: Set up starts from a place that holds a save

The first screen SHALL list the saves in the folder of Endstate and, when the engine supports it, those of the online backup, and SHALL offer to open another file. A place that is not ready SHALL say what is missing. It SHALL show no place that this version cannot read from.

#### Scenario: Nothing is saved here
- **WHEN** the folder holds no save
- **THEN** the place says so and "Open another file" stays

#### Scenario: The online backup needs a sign-in
- **WHEN** the person is not signed in
- **THEN** the place says it and leads to the page of the backup

#### Scenario: The person gives a file that is no save
- **WHEN** Endstate cannot take the file
- **THEN** the line below the heading says why, with a button that opens another file, and the places stay as they are

#### Scenario: The person leaves while a save comes from the online backup
- **WHEN** the save is on its way
- **THEN** Back and the page of the settings of Endstate stay open to the person
- **AND** after they leave, the save does not open by itself when it arrives
- **AND** the first screen says when it is here

#### Scenario: The person asks for an undo while a save comes
- **WHEN** the person opens "Undo changes" from the command palette
- **THEN** only the undo shows, and the save goes on as if the person had left it

### Requirement: Every app of the setup is in exactly one group

The screen SHALL put each app into one group: ready, not checked, already here, needs a replacement, licence to accept, to look at first, needs the one-time setup, to get yourself, stays behind, or not known yet. An app that the person turned off SHALL be in the group "turned off". The numbers of all groups SHALL add up to the apps in the setup, and the heading, the counts, the list and the button SHALL use the same numbers.

#### Scenario: The person presses a count
- **WHEN** the person presses the number of a group
- **THEN** its apps are marked, and a button beside the heading leads to a page with each of them, its reason and what the person can do

#### Scenario: The person chooses a replacement
- **GIVEN** an app that needs a replacement
- **WHEN** the person chooses one
- **THEN** the app moves to "ready" and the heading, the counts and the button change together

#### Scenario: Nothing is ready
- **WHEN** no app is ready and no settings are chosen
- **THEN** the heading says what is needed, the main button leads to the next choice, and no button to install stands there

#### Scenario: The person gets an app themselves
- **WHEN** no run can install an app of the setup
- **THEN** the app is in "to get yourself", and neither the heading nor the button counts it

#### Scenario: The package manager of an app is not set up
- **GIVEN** the engine names a one-time setup that this run cannot do, or that did not run
- **THEN** the apps that wait for it are in "need the one-time setup", and no count calls them ready or tells the person to get them

#### Scenario: The one-time setup waits for an answer
- **GIVEN** a run that can do the one-time setup, and that has something to do without it
- **WHEN** the person has not answered yet
- **THEN** the apps that need it are in "need the one-time setup", and the button does not count them
- **AND** after "Set it up" they are ready, and after "Leave these apps out" they are turned off
- **AND** the yes holds while the person answers the other questions, and until a run ends or the person leaves this setup

#### Scenario: A run only looks for an app
- **GIVEN** an app that the person gets themselves, with a place on a network
- **WHEN** the person ticks it
- **THEN** the box reads "Look for" and its name, and the app is in "to get yourself"
- **AND** no count of apps that are ready or that a run installs has it

### Requirement: Apps that share a package are one app on the screen

Two apps of the setup that lead to one package SHALL be one app on the screen, with one place in every count.

#### Scenario: Two apps lead to one package
- **WHEN** the engine names in `mapping.carriedBy` the app that brings the package of another app
- **THEN** both are one tile with one tick, the search finds it by both names, and the run gets both ids or neither
- **AND** each choice of the person for one of them can still be changed there

### Requirement: What the engine does not know is said as not known

What the engine does not know, or could not find out, SHALL read as not known. No count, label or sentence SHALL call it a result, and each SHALL say only what this run was asked to do and what the engine answered.

#### Scenario: The look at an app failed
- **WHEN** the dry run answers `failed` for an app
- **THEN** the app is in "not checked" with the reason, the line below the heading names it and says that the setup tries it all the same, and no text says that it was not installed or is not here
- **AND** the button counts it while its box is ticked, because the run gets it
- **AND** "Check again" is there, as the main button when no app is ready

#### Scenario: The engine does not know an app
- **WHEN** the outcome of an app is `unknown`
- **THEN** the app is in "not known yet", and no text says that it has no version

### Requirement: A run does what the screen shows at the press

The apps that the screen calls ready, the settings that it says come along and the files of the setup itself SHALL be exactly what the run does. When a new look answers something else than the screen shows, the run SHALL NOT start, and the screen SHALL say that something changed. An app in the run SHALL have a tick, or show the choice that put it there. An app that is here already SHALL have no tick.

#### Scenario: The setup changes between the look and the press
- **WHEN** the person presses the button and the engine answers something else than the screen shows
- **THEN** nothing is installed, and the person sees the new answer with their own ticks

#### Scenario: Settings stay ticked while their app is not in the run
- **WHEN** the engine leaves all rows of ticked settings out of the run
- **THEN** the count of what comes along does not have them, and the row and its list say that they are not in this run
- **AND** the result names them after the run, says that they did not come back because the person left out their app, and says that another setup with that app brings them back

#### Scenario: Nobody knows whose the ticked settings are
- **WHEN** the engine leaves ticked settings out of the run and names no app for them
- **THEN** the result names them and says that their app was not in this run, and names every app as the way to bring them back only when an app had no tick

#### Scenario: A part of the settings of an app is in the run
- **WHEN** the engine leaves out the app preferences of an app and writes its files
- **THEN** the count of what comes along has the app, and its list says which part comes and which does not
- **AND** the result says after the run that some settings of the app did not come back

#### Scenario: The app of the settings is open
- **WHEN** the look answers `app_running` for the settings of an app
- **THEN** they are not in the count of what is ready, and the row says to close the app

### Requirement: What needs a yes is not hidden behind an icon

An app from another source and an app with a place on a network SHALL stand in "to look at first" until the person ticks it. The list SHALL show the package, the version, the source and the place of each app in full, as `show-what-a-setup-writes` defines them, and the card SHALL show the same. With icons in view, a button below the counts SHALL lead to this list.

#### Scenario: An app comes from another source
- **WHEN** the setup opens
- **THEN** the count "to look at first" has the app, and the button to install does not count it
- **AND** its row and its card read "Source: " and the source

#### Scenario: A package has a long address
- **WHEN** the list or the card shows it
- **THEN** all of it is there, on as many lines as it needs

### Requirement: A choice says what the person gets and loses

For an app without its own version here, the card SHALL name each option with what it is, and with what the person loses, needs and does when the engine says it. It SHALL show the engine's whole note for the chosen option. "Don’t install" SHALL always be an option, and no option SHALL be chosen beforehand, also when there is only one and also in the list of all choices. A licence SHALL only be accepted by the person, app by app.

#### Scenario: Only a part of an app runs here
- **WHEN** the outcome is `partial`
- **THEN** the card says "Only part of it runs here" and what is lost

#### Scenario: Only the name of an app fits
- **WHEN** the engine offers an app and asks whether it is the one that the person had
- **THEN** the title asks the same, and the reason of the engine stands there before the person chooses
- **AND** no text says that it is the same app

#### Scenario: The save has only the settings of an app
- **WHEN** the engine offers the app of settings that the save holds without it
- **THEN** the reason of the engine stands there before the person chooses, and no other reason beside it

#### Scenario: The option is here already
- **WHEN** the engine sends `installed` for an option
- **THEN** the option says "Already here"
- **AND** no text says that an option is not here when the engine sends nothing

#### Scenario: The person takes a choice back
- **GIVEN** a chosen replacement, or an app that the person left out
- **WHEN** the person presses "Take this choice back"
- **THEN** the engine looks again as if nothing was chosen, and the app stands where it stood before

### Requirement: A person can go through the choices, or see them in one list

"Choose N replacements" SHALL show one app at a time with its options. Leaving SHALL keep every choice, and coming back SHALL start at the first app without one. A list of all choices SHALL show the old app, the options, what is lost and the choice, on one screen.

#### Scenario: The person stops half way
- **GIVEN** three of ten choices are made
- **WHEN** the person goes back and opens the choices again
- **THEN** the three stand, and the fourth app shows

#### Scenario: Every option is the app itself
- **WHEN** the engine marks every option of an app with `sameApp`, and no earlier choice was lost
- **THEN** the question says that it is the same app, and never that the app has another name or does not run on this system
- **AND** the name of its group, the button to the choices and their list call nothing a replacement

### Requirement: Settings and the setup's own files are off until the person turns them on

The screen SHALL say how many apps can bring their settings, with a switch that starts off and a list with a box or a reason for each. What the setup writes itself SHALL have another box with its own switch and a list of every place, in full. Neither switch SHALL change the other.

#### Scenario: No settings can come along
- **WHEN** the setup holds settings and none of them can come back here
- **THEN** the row says so, gives the reasons, and has no switch

#### Scenario: A setting waits for a choice
- **WHEN** a setting needs a choice from the person, such as the sound device of this computer
- **THEN** the row says that it waits for that choice, and not that it cannot come along

#### Scenario: Two settings write to the same place
- **WHEN** the engine says that ticked settings compete for one place
- **THEN** the row names them, says that neither comes along, and counts neither
- **AND** a change of the ticks makes the engine look again, when only it can tell whether both are still in the run

#### Scenario: Settings that change the computer itself
- **WHEN** the person turns the switch on
- **THEN** the row says that these stay off until the person chooses them one by one

#### Scenario: The setup brings a Home Manager configuration
- **WHEN** the row of the setup's own part shows
- **THEN** its list names the configuration and what Undo does not give back
- **AND** when the engine says that its look did not check the configuration, the list and a note say so before the setup starts

### Requirement: Each thing that a setup writes has one place on the screen

Each row of the engine's `restoreEntries` SHALL be with settings that have a box, with settings that have a reason instead of a box, or in the list of what the setup writes itself, and in only one of them. The name beside a box SHALL come from the engine's list of modules or from the ID of the module, never from the setup.

#### Scenario: A setup holds saved sets of settings
- **WHEN** the engine names settings only as `config-set` rows, and its list of modules does not have them
- **THEN** each of them has a box or a reason, and none is in the list of what the setup writes itself

#### Scenario: Nobody knows the app of saved settings
- **WHEN** a saved set belongs to a module that the engine does not know
- **THEN** it has the reason and no box, also when the setup installs an app of that name

### Requirement: The screen shows the work on each app

While a run works, the screen SHALL show how many of the apps are done, the app at work and what happens to it, and the state of each app on its tile. Each tile SHALL say its state in words. The numbers SHALL come from the events of the run. Undo and Back SHALL NOT be offered while it runs. During a look Back SHALL stay, and the answer of a look that nobody waits for SHALL change nothing.

#### Scenario: The run has more room than the page before it
- **WHEN** the run starts
- **THEN** no icon gets smaller, and all icons can get larger once, in one move
- **AND** no icon changes its place after that until the run ends

#### Scenario: The run skips an app
- **WHEN** the run says that it skipped an app that it was to install
- **THEN** its tile says that it was not installed, and never that it is done

#### Scenario: One app takes long
- **WHEN** the same app is at work for five minutes
- **THEN** the page says below its name that it still installs, and since when
- **AND** it says to answer the window of the installer, where the package manager has installers with windows
- **AND** the next app starts anew

#### Scenario: An installer can ask for a yes
- **WHEN** the run installs an app from a package manager whose installers can make Windows ask
- **THEN** the page says that Windows may ask, and never that it does

#### Scenario: The engine says nothing about an app yet
- **WHEN** the run has no event for an app
- **THEN** the tile stays in its waiting state, and no text says that it is done

#### Scenario: The person leaves the look at what can be undone
- **WHEN** the person presses Back before the engine has answered
- **THEN** the page from before shows, and says that Endstate still ends that look
- **AND** an answer that nobody can read ends the look with a reason, and not with a page without an end

### Requirement: A run that stopped can go on

When an error ends a run, the page SHALL keep every app with its state, say how many of the apps of the run are here and how many wait, and offer to carry on with the rest. That SHALL start the same setup again, with the same choices. The reason of the engine, what can be undone and the steps SHALL be one press away.

#### Scenario: The person carries on
- **WHEN** the person presses the button that carries on
- **THEN** a run starts with the lists of the run before, and the engine leaves alone what is here already
- **AND** when the file of the setup changed meanwhile, nothing is done and the page says so

#### Scenario: The engine named no app
- **WHEN** the run stopped before the engine said how an app ended
- **THEN** the line below the heading has the reason, and no count of apps

### Requirement: The result has one state for each app

After a run each app SHALL be installed, waiting for a restart, installed with a problem, failed, without the yes of the person, without a known end, or in the group that it had. A failed app SHALL say why in plain words and offer to try again. What is left for the person SHALL stand in one list. An app or settings left as they were because a program was open SHALL be named, with the engine's own sentence when it sends one.

#### Scenario: One app fails
- **WHEN** one of ten apps fails
- **THEN** the heading counts nine, and the failed app shows first with its reason
- **AND** the words of its installer stand in the details, and not in the place of the reason

#### Scenario: An app needs a restart
- **WHEN** an app was installed with `rebootRequired`
- **THEN** the line below the heading says how many apps a restart finishes, and no count calls them ready to use
- **AND** none of them has a row or a button of its own

#### Scenario: An installer reports a problem, and the app is here
- **WHEN** an app failed with `addedOnFailure`
- **THEN** the app is "installed with a problem", and counts neither as failed nor as ready to use

#### Scenario: The person says no to an installer
- **WHEN** the engine answers `cancelled_by_user` or `user_denied` for an app
- **THEN** its row says that it did not get the yes, with the button "Ask again", and it is not called failed
- **AND** no text says that the person said no, because a closed window looks the same

#### Scenario: Several things are left
- **WHEN** an app failed and the settings of another one are not in
- **THEN** each has a row of its own, with a button that does the next thing
- **AND** when apps ended badly in more than one way, one count has all of them and leads to their list

#### Scenario: The person tries one app again
- **WHEN** the person presses "Try again" in the row of an app
- **THEN** the row stays in its place and its button shows that it works, while the rest of the result stays as it is
- **AND** the run gets that app with its settings, and nothing else
- **AND** the row then goes, or says how it ended this time
- **AND** when the engine would install another package than the person approved, no run starts and the person sees the setup again

#### Scenario: Nobody knows how an app ended
- **WHEN** the run was to install an app and its answer does not say how that ended
- **THEN** the app is in a group of its own, whose words say that Endstate did not say how it ended

### Requirement: The top of the result says what the run did

The words at the top SHALL NOT say that all is done while an app or a setting failed, while ticked settings did not come back, while an app waits for a restart, while an app that the person did not leave out did not come, while the engine reports an error, after a try that changes nothing, or when nobody knows the end.

#### Scenario: Every app came, and a setting did not
- **WHEN** the run failed to bring one setting back, or put it back as it was after a problem
- **THEN** the settings have a row under "Left for you" with the reason, or the line below the heading says that some settings did not come back

#### Scenario: Apps stayed behind
- **WHEN** the run brought every app that it was to bring, and other apps stay behind or are not known yet
- **THEN** no text calls the result a failure
- **AND** the line below the heading says how many apps did not come, and a row on the page has the name and the reason of each

### Requirement: What was ticked and did not come back is named

Everything that the person ticked and that did not come back SHALL be named after the run, with the reason in plain words and with what the person can do. One sentence can name several of them when the reason is the same. A sentence says "some settings" when another part of them came.

#### Scenario: The app of ticked settings is not on this computer
- **WHEN** the engine passes ticked settings because it did not find their app
- **THEN** the result names them, and says to install the app, to start it once and to set up again
- **AND** when the app is here and only the place of its settings was not found, the sentence says to start the app, and not to install it

#### Scenario: An app has to start once first
- **WHEN** the engine passes ticked settings because their app was never started
- **THEN** the row says to open the app once and to close it, and "Put settings in" brings them
- **AND** no text calls it a failure or a loss

#### Scenario: The app of the settings was open during the run
- **WHEN** the engine passes ticked settings because their app was open
- **THEN** the row says to close the app first, and "Try again" brings them
- **AND** when it is still open, the row says that

#### Scenario: The person left out the app of ticked settings
- **WHEN** settings had a tick, and the lists of the run left them out with their app
- **THEN** the line below the heading says that some settings did not come back, although the run did what its lists said

#### Scenario: The engine undid what it had begun
- **WHEN** the engine stopped at settings and put back what was there before, or could not
- **THEN** the sentence about them says which of the two it was

#### Scenario: The person ticked what the setup writes itself
- **WHEN** a file that the setup writes itself did not take its place, or the engine passed it because it did not find the app that the setup names for it
- **THEN** the result names the file or that app, also when settings of an app did not come back either
- **AND** nothing says that the setup did all that was asked

#### Scenario: Two parts of the same settings stayed out for two reasons
- **WHEN** one part stayed out because its app was not in the run, and the run failed at another part
- **THEN** the result says both

#### Scenario: The engine gives no reason
- **WHEN** the engine passed ticked settings and says nothing of why
- **THEN** the result names them, and says that the reason is not known

#### Scenario: The setup's own files had no tick
- **WHEN** the run brought settings, and the person left the box of the setup's own files empty
- **THEN** the result says that these files were not written, lists them, and says how to get them
- **AND** a file whose app only the setup names says so, before and after the run

### Requirement: The result says of every plain file what happened to it

The result SHALL say of the plain files of an app what the event of each file says: all came, some came, or none. The sentence, the card of the app, the list and the numbers SHALL say the same. That something could not be put back SHALL stand only where the engine had to put something back, and it never does so for plain files. An error of a program SHALL never stand in a sentence.

#### Scenario: One file of an app cannot be written
- **WHEN** some files of an app took their place and one did not, whatever the engine calls the end of the whole
- **THEN** the sentence says that some settings of the app did not come back, names the file and says why
- **AND** the card and the list say that the settings came along only in part

#### Scenario: No file of an app can be written
- **WHEN** none of the files took its place
- **THEN** the sentence, the card and the list say that the settings did not come along

#### Scenario: The save does not have the files
- **WHEN** the engine reports, by the state of the files or by the code of their failure, that the save has none of the files, or not one that the setup needs
- **THEN** the result says that the save does not have them, and to use another save or to make a new one
- **AND** a file of an app that the setup can go without is no loss beside others that came

#### Scenario: The save does not have a file that the setup writes itself
- **WHEN** the person ticked the files that the setup writes itself, and the save does not have one that belongs to no app, also when the setup can go without it
- **THEN** the result names it as one that did not come back
- **AND** does not say that the setup did all that the person asked

#### Scenario: Only the words of the engine say why a file did not come
- **WHEN** a file failed, and the engine has no code for the reason
- **THEN** the result says that Endstate could not write it, to try once more, and to use another save if that does not help
- **AND** the sentence of the engine stands in the list behind the line, when a person can read it

### Requirement: The newest setup can be undone as a whole

The result SHALL offer Undo for the newest setup. Every end of a run SHALL name the way back that exists, or say that there is none. Before anything changes, the screen SHALL say which apps leave, which settings come back, what stays, and what Undo does not bring back. The result of the undo SHALL name what it kept and why.

#### Scenario: Undo keeps an app
- **WHEN** the engine keeps an app
- **THEN** the result of the undo names it with the reason
- **AND** the app stands with its icon among those that left, and when the engine has more to do, "Try again" shows what is left before it removes anything

#### Scenario: A file of the person goes back

- **WHEN** an undo would put back a file outside the places where apps keep their settings
- **THEN** the page before the undo does not say that the documents and photos are not touched

#### Scenario: A step of the undo cannot be taken back
- **WHEN** a press marks settings of a setup as undone, so that an earlier setup can be undone
- **THEN** the page says before the press that this cannot be taken back

#### Scenario: The undo has a warning
- **WHEN** the engine gives warnings with the look at what can be undone, or with the undo itself
- **THEN** the page says each of them once, and a file that the engine keeps has the engine's next step beside it

#### Scenario: An older engine gives a run no name
- **WHEN** the run brought settings back and the engine did not name the run
- **THEN** Undo is there, and it undoes the settings

#### Scenario: Apps were installed on Windows
- **WHEN** a run on Windows installed apps
- **THEN** the result says that the apps stay, and that the person removes them in the Windows settings
- **AND** the button reads "Undo the settings" when the run brought settings back, and is absent when it did not

#### Scenario: The run ends without an answer
- **WHEN** the run ends with an error and no data, or nobody knows how it ended
- **THEN** the page says that a part of it may be done, and names "Undo changes" and the page where it is

#### Scenario: The person goes back after an undo
- **GIVEN** an undo that changed something of the run on screen, of its apps or of its settings alone
- **WHEN** the person leaves the undo
- **THEN** the places to set up from show, and never the result that is not true any more

### Requirement: Set up works by keyboard, by screen reader and in a small window

The rules of the Save screen for the keyboard, the names of the tiles, Escape, reduced motion and 800 by 600 SHALL hold here too. In a list of rows, each box and each button SHALL have the name of its app in its own name. When a card or a list opens, the focus SHALL go to its button to close, never to a control that changes a choice. The buttons of a step SHALL stay in sight in the small window, however long the page is.

#### Scenario: Keyboard alone
- **WHEN** a person uses only the keyboard
- **THEN** they can open a save, choose a replacement, turn settings on, start the run and undo it

#### Scenario: A save with many apps
- **GIVEN** a save with 170 apps
- **WHEN** the setup, its run or its result shows in a window of 1200 by 800
- **THEN** the icon of each app is in sight at once, and so is the main button
- **AND** nothing scrolls there, also after Endstate chose the replacements
- **AND** in a window of 800 by 600 at least four rows are in sight, and no line lies half under the buttons

#### Scenario: The question and the answers with any number of apps
- **GIVEN** a save with 1, 6, 30 or 160 apps
- **WHEN** the setup, its run, its result, the answer of "Check it" or its undo shows, at 1152 by 752 or 800 by 600
- **THEN** the switch of the settings, "Left for you" and each answer are in sight, and not behind the buttons
- **AND** the heading of the result is in sight when it opens, and no line that comes later moves it away
- **AND** with few apps their icons get smaller, and with many apps their frame gets lower and scrolls
- **AND** only for the answer of "Check it" the page can scroll by itself, once

#### Scenario: The computer needs a one-time setup
- **WHEN** the engine reports it before or after a run, in a window of 800 by 600
- **THEN** its message and what the person can do about it stand beside the buttons of the step, all in sight
- **AND** the line of the settings is in sight too, or, when the apps take its room, the button "See the settings", before the person scrolls

#### Scenario: The person leaves out the app that needs the one-time setup
- **WHEN** the engine looks again without that app
- **THEN** the app keeps its place and its words, and a new tick offers the setup again

#### Scenario: Only the one-time setup happened
- **WHEN** every app fails after a yes to it
- **THEN** the result says that no app was installed and that the setup stays, and not that nothing was installed

### Requirement: A fault in one screen leaves the others

When a screen of the app cannot be shown any more, a page SHALL take its place that says so in plain words and offers the way back to the start. Every other screen SHALL stay as it is. The page SHALL say that nothing changes on this computer only while no command that changes it runs, and otherwise that what was started may still go on.

#### Scenario: The setup screen stops before a run
- **WHEN** the setup screen cannot be shown and no run has started
- **THEN** the page says that the screen stopped working and that Endstate changes nothing on this computer now
- **AND** the way back leads to the start, and a setup can be opened again
- **AND** the bar of the screen stays, and "Copy what happened" copies the fault, which is not on the page itself

#### Scenario: The screen stops during a run
- **WHEN** the screen that shows a run cannot be shown, and the engine still works
- **THEN** the page says that what was started may still go on
- **AND** when the engine ends, the page says how the setup ended and that nothing changes now

#### Scenario: The save screen stops after it wrote the file
- **WHEN** the file of a save is written, and the screen for it cannot be shown
- **THEN** the page says that the save is written and where the file is, also while the engine takes note of it and when it could not
- **AND** says nothing of how that note ended

#### Scenario: The whole app stops during a run
- **WHEN** no part of the app is left that knows of the run, and the engine still works
- **THEN** the page offers no way to start anything
- **AND** when the engine ends, the page says how the setup ended, and offers the way back to the start

#### Scenario: The screen stops during the last look before a run
- **WHEN** the person pressed "Set up", and the screen cannot be shown any more before the engine has answered the look
- **THEN** the run does not begin

#### Scenario: An ID is a word that programs use themselves
- **WHEN** an app, a module or a package manager of a setup has an ID such as "constructor"
- **THEN** every screen shows it like any other ID

### Requirement: A press does what the person saw

A press SHALL do what stood under the pointer when the person pressed. The second press of a double click SHALL NOT press what came there meanwhile.

#### Scenario: A double click opens the list
- **WHEN** the person presses "List" twice, and a button that leaves apps out comes to that place
- **THEN** every app keeps its tick
