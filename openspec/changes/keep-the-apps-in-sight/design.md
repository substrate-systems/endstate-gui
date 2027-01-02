## Context

The engine sends the names of the apps together, after the package managers have answered. Before that it says only which stage it is at. Its answer has the icons, and so have the answer of `scan` and `profile inspect`. The preview of a setup (`apply --dry-run`) has none.

## Decisions

### A tile is known by its name

The same app has another key in each answer: the reference in an event, the `excludeId` in a save, the row in Manage. Its name is the same in all of them, so the board uses the name to keep the tile. Two apps with one name have a number each. When the engine gives an app another name in its answer, its tile goes and a new one comes.

### Places are worked out, and a script moves the tiles

The board works out the place of each icon and moves the tile there with the animation interface of the browser. A CSS transition does not work here: a browser forgets it when an element changes its order in the page, and the order is what a screen reader reads.

### What the app knows is dim, and has a time

`show-the-wait` changes this for a look of Save and of Manage: these apps and the names of the installed programs are bright and still, and nothing is counted or marked before the engine reads the settings. What follows here about dim apps then holds for no look.

The last look is not what is here now. So its apps are dim, one line says when Endstate found them, and no number counts them. An app that is gone since then goes with the answer. The last look is kept in the database of the web view, which stays when the app closes. A look that could not read a place with apps does not replace it, in Save as in Manage. A place that has only settings does not count here. When it cannot be read or written, a look begins with nothing.

An `installed-app` event says that a program is here, and not that a save holds it. Such a tile has no number. In Save it stays until the look has ended, because only the answer says what counts: a board that lost its programs at the first `item` event became small and then grew again. Those that do not count go together, once. In Manage it is bright, and a person can look at it for longer, so it stays after the answer too (`src/lib/seen-programs.ts`). A program is the same as an app of the answer when their names are equal without the version, the processor and what stands in brackets, or when their versions are equal and one name has the words of the other. Everything else stays apart: two tiles for one app are better than an app that vanishes.

### Apps that come at once show one after the other

`show-the-wait` takes this wave out of a look of Save and of Manage: the apps are there at once. It stays for the apps of a save that a person opens.

The names come in one burst. The board lights them up in the order of their places. The wave gets shorter for each app when there are more of them, so the last one is bright at most one second after the engine named it (`waveDelay` in `src/lib/motion.ts`). The answer never waits for this: when it comes, all apps are there.

### One place for every duration

`src/lib/motion-tokens.json` has the durations and the curves of the boards, for the styles and for the scripts. Only transforms and the opacity change. A page leaves the places of its tiles and its title behind for a few frames: the tiles go on from there, and the old title fades there. A move that a new state interrupts goes on from where the tile is. When many tiles move at one time, those that would go far dissolve instead, because 200 paths that cross say nothing.

### Opening a save starts with a preview

When the engine has `features.previewNetworkPaths`, a save opens with `apply --dry-run --show-left-out` and not with `plan`. The command has no restore, no lists and no hash of the file, because nobody has chosen anything and the app does not know the file yet. This is safe for four reasons:

- The contract of the engine says that this first look opens no path on a network share, also for a save from someone else. It names such paths in `networkPaths`, as `plan` does, and the screen shows them before the person chooses.
- The answer has the hash of the file that it is about. Every later command carries that hash, so the engine refuses a file that changed in between.
- An answer without a hash offers no run. The screen says that it cannot read the answer.
- An engine without the feature gets `plan` first, and its preview has the hash that `plan` gave.

Two commands for each save were the other way. They ask the package managers twice for the same answer.

### A look that the person left

The engine has no command that stops a look, and the app has no stop that is proven safe. So the app drops the answer of a look that the person left, and the look ends by itself. The next save opens at once with its apps, and its look waits for that end, because two looks at one time get into each other's way at the package managers. What the engine still says about the first save does not show on the second.

The button "About" beside a save works while a look that the person left still ends. A copy that goes online only reads the file. When the person says yes to deleting the save, the app leaves the look before the file goes.

### Packing

A save with everything in it is a copy of the file that the look wrote, which takes no time. The apps still go into the file on the screen, for one second and a half. The number in the title is there only when the engine writes the file anew and names the apps.

## Risks

- A person can take the apps of the last look for the answer, more so since `show-the-wait` shows them bright. The title says that Endstate still looks, the line says the time, no number counts them, and nothing can be pressed.
- In Save, a program that the answer does not have goes without a word, so a person can believe that the save holds it. The list of the finished save shows what it has, and Manage names the others.
- The file with the last look can grow with many icons. It holds at most 1500 apps, and no icon above 48 000 characters.
