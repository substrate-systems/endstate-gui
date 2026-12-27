## Context

`show-what-a-setup-writes` decides which boxes exist, which start ticked, which lists go to the engine and when a run may start. This change draws that. The parts take plain rows, so they hold no rule of their own and can be tested without an engine.

## Goals / Non-Goals

**Goals:** every app in one group; each promise of the safety logic in sight; the same parts as Save; 800 by 600 and up; keyboard alone.

**Non-Goals:** undo of one app, picking apps by hand, versions, kits, links from others, another computer, documents and photos. They have no button on these screens, also not a disabled one.

## Decisions

### The group is one word on a row, and the screen only counts
A row has one `group`. The heading, the counts, the list and the button read the same rows, so they cannot differ. A function sorts an app into its group from the answer of the engine; the screen never does.

### "To look at first" is a group of its own
An app from another source and an app with a place on a network start without a tick. Among several hundred icons a person would miss them. They get their own count, which filters to them, and they are never part of "ready" before the tick.

### The list has whole lines
Icons hide the package. The list therefore shows each app on a row of its own with the package, the version, the source and the place in full, wrapped and never cut. The accepted design draws tiles in the list; tiles cannot hold these lines. A line below the counts leads from the icons to the list.

### Settings and the setup's own files are rows with a switch
Both start off. A row says what it is and how much, a button opens the whole list, and the switch decides. The two never share a switch.

### Nothing is suggested without a mark from the engine
The accepted design suggests one option for each app. The engine has no such mark. Until it has one, the list of replacements starts without a choice, and "Let Endstate choose" is not shown.

### A control waits in its place while the engine looks
After a choice the engine looks again. A tick, a switch or an answer stays where it is for that time and takes no press. Turned off or taken away it would lose the focus, and a person with a keyboard would stand nowhere.

## What the engine does not say yet

- **What the app itself would do here while another choice stands.** With a replacement chosen, the answer has only the replacement, and not whether the app itself could be installed here. The person who opens the card sees the options of the engine and "Take this choice back", but no line that says what comes back with it.
- **Every owner of a module.** `packageModuleMap` has the modules of Winget and Chocolatey packages, and not those of a Flatpak or Nix package without a `mapping`. The settings of such an app can stay ticked while it is not in the run, and the screen can only say "Not in this run" beside them.
- **Whether a replacement is here already.** `mapping.suggestions[].installed` comes only from `plan`, which Set up runs at the first look. The app does not read the field from there yet, so the "already here" label does not show, and a chosen one can turn out to be here only after the next look.
- **Which settings come when nobody could look at their app.** The engine leaves out settings whose app it did not find, also when the look at the app failed. The screen can only say that they can't come along, until a next look succeeds.
- **What a save in the online backup holds.** The list has a name and a time for each save, but no number of apps and not the systems that it is for. The person chooses by the name and the date, and sees what is inside only after the save came to this computer.

## Risks / Trade-offs

- A setup of only Nix apps has a package line on nearly every row. The rule for the line is that of `show-what-a-setup-writes`, and the list scrolls.
- The result has more groups than fit beside each other at 800 pixels. They wrap, and the tray gives up the height.
