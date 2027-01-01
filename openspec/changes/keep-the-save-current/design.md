## Context

`saves list` names two saves. `newest` holds everything, and `compareWith` is the last state that a person made or accepted. Between them are the changes that Endstate saved by itself. `saves refresh` puts what changed into the newest save. `saves undo` takes the newest change back, or goes back to an earlier save by hand.

## Goals / Non-Goals

**Goals:** a person sees in one line whether the save is current, repairs it with one press, and can take that back.

**Non-Goals:** to compare saves in the app, to save settings without a person, and to delete a save.

## Decisions

### 1. The order of the look

`saves list`, `scan --manifest <compareWith.file>`, `saves refresh`, `updates`. The apps show after the second one. When the refresh saved something, the app reads the list again. This is not a change of the computer, so the look goes on. "Save them" and "Undo" do change what the look compares with, so they make it old like any other save.

### 2. What counts as "in your save"

A change is in the save when its row in `scan` has `inNewestSave` `true`, or when the automatic save of this look took this version in. An app can have moved on since the save, and then it is not in the save yet. An app that is gone stays in the save, so it is neither.

### 3. "Save them" and "Keep them all"

Both run `saves refresh --by-hand`. The button says "Save them" while something is missing in the save. When the save has all of it, only the group of the changes has a button, "Keep them all": the person accepts the changes, and they no longer show. The words of the result follow what the engine did, "Saved 3 changes" or "Kept 3 changes".

### 4. The apps stay while the engine saves

The look is old then. The screen keeps the names and the icons and nothing else, as during an update.

### 5. "Undo" is one press, going back is two

"Undo" takes back one change that the person sees. Going back can take many apps and settings out of the save, so the screen first shows the answer of the dry run and asks.

### 6. The switch

The engine has the switch, and the app does not store it. While its state is not known, the switch is disabled and says so. In the panel, an engine without the switch keeps "Check once a day". The receipt of a save and the settings have the switch too. On the receipt it does not show while its state is not known.

The engine adds only to its own copy. The person has a file too, and can erase the computer with that file in hand. So the line below the switch names the copy on this computer, and on the receipt it says that the file stays as it is. The panel says when only this computer has what changed since the file.

- With a save that the engine does not keep, there is nothing to add to. The panel then offers a new save. Without any save, the panel shows too, with "Save this computer first".
- Without a daily run, for example as an AppImage, Endstate still saves when Manage opens. The panel says so.

### 7. The note after a save by hand

The app captures first, to show what it found, and writes the file when the person presses the button. So a `capture` that also keeps its file would keep a save that nobody asked for. `saves keep --from <file>` runs after the file is at its place. When it fails, the save is still good, and one line says that Manage does not know about it. When the engine refuses the file itself, the line says that this save can't be used, and why.

### 8. Old engines

`commands.saves` decides about "Save them", "Undo" and the history, and `--save-changes` in `commands.schedule.flags` about the panel. Without them the screen is as before.

## Risks

- A look on Windows can take longer, because the refresh asks Winget once more. The apps are on the screen before it.
- The count of the changes can differ from the count of the save, because the refresh is a second look. The words use the answer of the refresh.
