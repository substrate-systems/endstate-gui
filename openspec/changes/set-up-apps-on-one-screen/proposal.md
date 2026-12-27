## Why

Set up shows its list as rows of status words. A person who moves to another computer has to find out alone which apps come along, which need a choice and what is lost. Save has a new screen with the apps as icons. Set up gets the same parts, so that both ends of a move look and work alike.

## What Changes

- One screen shows every app of a setup in exactly one group: ready, already here, needs a replacement, has a licence to accept, to look at first, needs the one-time setup, to get yourself, stays behind, left out, could not be checked, or not known yet. The heading and the groups add up.
- Apps show as icons or as a list. The list has the package, the version, the source and a place on a network in full, beside the tick. A card has the same for one app.
- A person chooses replacements one by one, or ticks them in one list that says what each choice loses. Nothing is chosen beforehand, and nobody but the person accepts a licence.
- Settings stay off until the person turns them on. What the setup writes itself has its own row, its own list and its own tick.
- The run shows the progress of each app. The result has one state per app, says why an app failed, and offers to undo the newest setup. On Windows that takes back only its settings and files, and the screen says that the apps stay.

What a run may do, and what the screen must say before it, stays as `show-what-a-setup-writes` defines it.

## Capabilities

### New Capabilities

- `setup-screen`: the screen that sets up a computer from a save: places, groups, choices, progress, result and undo.

## Impact

- New parts in `src/components/app/setup/`, on the shared parts in `src/components/app/board/`.
- `src/components/app/intent/setup-flow.tsx` and its panels, once the logic of `show-what-a-setup-writes` has its final functions.
- `restore-files-outside-app-settings` describes the screen before this one. Its rules for what goes to the engine hold here too: the shared functions build each list, and only a whole module ID goes into one. Where both speak of the page, its words or the result, this change and `show-what-a-setup-writes` hold.
- `src/components/app/screen-boundary.tsx` stands around each screen of the app, not only this one.
- No change to the engine. It does not mark one suggested replacement yet, so the list of replacements names each option and suggests none.
