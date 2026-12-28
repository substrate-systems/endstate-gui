## Context

The engine sends the names of the apps together, after the package managers have answered. Before that it says only which stage it is at. Its answer has the icons, and so have the answer of `scan` and `profile inspect`. The preview of a setup (`apply --dry-run`) has none.

## Decisions

### A tile is known by its name

The same app has another key in each answer: the reference in an event, the `excludeId` in a save, the row in Manage. Its name is the same in all of them, so the board uses the name to keep the tile. Two apps with one name have a number each. When the engine gives an app another name in its answer, its tile goes and a new one comes.

### Places are worked out, and a script moves the tiles

The board works out the place of each icon and moves the tile there with the animation interface of the browser. A CSS transition does not work here: a browser forgets it when an element changes its order in the page, and the order is what a screen reader reads.

### What the app knows is dim, and has a time

The last look is not what is here now. So its apps are dim, one line says when Endstate found them, and no number counts them. An app that is gone since then goes with the answer. The last look is kept in a file of the app. When it cannot be read or written, a look begins with nothing.

An `installed-app` event says that a program is here, and not that a save holds it. Such a tile is bright and has no number. In Save the first `item` event ends them, except those that the engine then names. In Manage a person can look at them for longer, so they stay (`src/lib/seen-programs.ts`). A program is the same as an app of the answer when their names are equal without the version, the processor and what stands in brackets, or when their versions are equal and one name has the words of the other. Everything else stays apart: two tiles for one app are better than an app that vanishes.

### Apps that come at once show one after the other

The names come in one burst. The board lets them in over about two seconds, while the engine collects the settings. The answer never waits for this: when it comes, all apps are there.

### Packing

A save with everything in it is a copy of the file that the look wrote, which takes no time. The apps still go into the file on the screen, for one second and a half. The number in the title is there only when the engine writes the file anew and names the apps.

## Risks

- A person can take the dim apps for the answer. The title says that Endstate still looks, the line says the time, and nothing can be pressed.
- The file with the last look can grow with many icons. It holds at most 1500 apps, and no icon above 48 000 characters.
