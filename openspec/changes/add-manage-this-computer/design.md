## Context

The start screen has two doors and one chip. The chip shows one thing at a time, so a number of drifted apps hides an upload that waits for sign-in.

`scan` answers from the computer in some seconds. `updates` asks the servers of the package managers and can take two minutes. Another run of Endstate can hold the package managers, and then each of the two waits.

## Goals / Non-Goals

**Goals:** a person without technical knowledge sees all their apps, which have an update, what changed since the last save, and what nobody could check.

**Non-Goals:** to update, save, remove or install from this screen, to compare two versions in the GUI, and to change the flows of Save and Set up.

## Decisions

### 1. The door is left out without `scan`

The GUI leaves out a feature that the engine does not report, as it does with the daily check. A door that opens on "update Endstate first" promises something that it cannot do. The app ships with its engine, so only a person who chose an engine of their own can see two doors. While the engine is not known yet, the start screen shows all three doors and none can be used.

With `scan` and without `updates`, the screen opens, and it says that updates were not checked.

### 2. Two answers, one row for each app

The key of an app is its `source` and `ref`. The GUI joins the two answers on it and computes nothing about a version.

- `scan` first, then `updates`. The apps are usable as soon as `scan` has answered.
- An update without an app of `scan` gets a row with the name that `updates` gives, or else its `ref`. Otherwise the number in the heading and the marks would not agree.
- Both commands go through the streaming runner. The other runner blocks the window while a command runs, and does not deliver the event `waiting`.

### 3. The GUI checks the shape of an answer

The parser refuses an answer without its lists. The screen then says that it cannot read the answer. Without this check a renamed list would show as "no apps".

One odd row costs only what it does not say. A row with an unknown `change` is "not checked", and a row without a name has its reference as the name. The other apps stay, because a person has more use for the good rows than for an error. An app that is "not checked" keeps the screen from saying that nothing changed.

An unknown `status`, `reason`, `source` or `group` is accepted, because the contract may add some. An unknown reason shows "not checked" without a cause. An `icon` that is no PNG data address costs only the icon. Names, makers and versions are text of other programs, so they show on one line, short and without invisible characters.

### 4. One function decides what is known

`whatIsKnown()` in `src/lib/manage-known.ts` takes both answers, the save and the times. It gives the rows, the counts, the state of the save and what is complete. The title, the line below it, the counts, the groups, the empty lists and the cards take their words from it, and none of them reads an answer. A test holds the words against some thousand generated answers.

A sentence about everything needs all of these:

- every source of `scan` was read, or its package manager is not on the computer
- no source of `updates` failed, and at least one answered. A source that the engine never asks is harmless when no app comes from it
- no app is "not checked", and no other package of the system stays unchecked
- both looks began after the save was made, and after the last save, set up, undo or update that the app started

### 5. "Not checked" is about two different questions

An app can be compared with the save while nobody looked for its updates, and the other way round. The screen has one number for both, "not checked", in which each app counts once. It opens these apps, and the card of each says what was not checked and why. Two numbers would say more, and make the line of counts too long to read.

| Situation | Words |
|-----------|-------|
| `updates` found some | "3 apps can be updated" |
| It found none, and every app has an answer | "Everything is up to date" |
| It found none, and a source failed or an app has no answer | "No updates found", and what was not checked |
| It gave no answer | "12 apps on this computer", and why |
| Nothing changed, and every app was compared | "Nothing changed since 4 May" |
| No change found, and something was not read or compared | "No changes found since 4 May" |
| No app was compared | why, for example "Your save is from another computer" |

An app without a row in `updates` is never called up to date. Its card says "No update found".

### 6. The numbers add up

- The number in the heading and on the door is the number of rows of `updates` that a person can update. Apps that stay on their version have a number of their own. The package managers that Endstate works with (`neededByEndstate`) are in neither number.
- "Apps on this computer" are the rows with `installed` `true`.
- The numbers under the icons are "can be updated", "changed", "stay on their version", "as you saved them", "you update by hand" and "not checked". A number of 0 does not show. They do not add up, because an app can have an update and be changed.
- An app that the person left out of the save has no number. The engine compared it, so it is not "not checked". The list and its card say "Not in your save".
- In the list each app is in one group: updates, then changes, then the other apps, and apps that a person updates by hand in a group of their own. A group is called "Other changes" when a changed app is in another group, and "Other apps" when it does not hold all apps.

### 7. The last number is kept in the app

The engine does not store the answer of `updates`. The GUI keeps `count` and `checkedAt` of the last answer in its own storage, and shows the number on the door with the time of the check. Without a check, or with none found, the door has no number.

### 8. The look runs when a person opens the screen

- The GUI never starts `updates` by itself. It runs when the screen opens and when the person asks again.
- A person who leaves the screen does not stop the look. When they come back while it runs, no second one starts.
- A person who comes back later sees the apps of the last look, with its time, until the new answer is there. After a save, a set up, an undo or an update they do not, because the old look is no longer true. `src/lib/computer-state.ts` marks when one of these commands begins and ends. A save under the same path counts as another save when the daily check ran in between.
- When another command stopped the look for updates, it starts again while the screen is open, three times at most.
- When the save cannot be read, the GUI scans without it and shows the engine's message, so the person still sees the apps.

### 9. Lines below the doors

The daily check, what it found and the upload are three facts, so each has its own line. A failed check no longer hides an upload that waits for sign-in. A running check still hides the result of the run before it. The number of changes that the check found has a line too. It leads to Manage, and without that door to a new save.

### 10. The card stands beside its app

The card is a dialog with the focus inside it. Escape and a click outside close it, and the focus goes back to the app. It needs a place beside the clicked app, which `Dialog` cannot give, so `src/components/ui/anchored-dialog.tsx` wraps the same Radix parts.

## Risks / Trade-offs

- **`scan` is not in a released engine yet.** The GUI is built against its written contract, and the fake engine follows it. A test holds the fake engine to the parser.
- **Several hundred apps.** The icons shrink until they fit. Below 30 pixels the icons keep their size and the area scrolls, with a button "More below".
- **The engine does not say what is a tool or a setting.** The screen has no group for them until it does.
- **Icons are data of other programs.** The GUI shows only PNG data addresses, in an `img` element, and never an address on a network.
