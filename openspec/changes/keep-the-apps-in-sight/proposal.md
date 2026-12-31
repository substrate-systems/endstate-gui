## Why

A look at a computer can take half a minute. In that time Save showed an empty frame, Manage showed grey squares and Set up showed one line with a spinner. Then everything came at once on a page of another size, with letters that turned into icons. A person could not see that anything happened, and lost what the app knew already.

Opening a saved file showed even less: its apps are in the file, with their names and icons, and the screen asked the package managers before it showed one of them.

## What Changes

- One board for the look and for its answer. An app keeps its tile from the first moment to the last, and moves to its new place when the board changes.
- Endstate keeps the apps of its last look, with their icons. A new look begins with them, dim, and says when they were found. The engine lights them up.
- The `installed-app` events of the engine show the programs of the uninstall list while the package managers work.
- Saving shows the apps going into the file, and the file closes at the end.
- A saved file opens on the board of Set up at once, with the names, makers and icons that it holds. The page "What's inside" goes away. What it said about the file is behind the button "About" with the name of the save. It stands beside each save on the first page of Set up, with the way to copy the file online and to delete it.
- Opening a save asks the engine once, with a preview that changes nothing, when the engine reports `features.previewNetworkPaths`. An older engine gets `plan` first, as before.
- A person who leaves a look can open the next save at once. Its apps show, and its look starts when the engine has ended the one before.
- The places of Set up show small pictures of the apps in each save, its date and the number of its apps.
- Manage and Save each run a look of their own, and the two do not run at the same time: Manage starts none while Save looks, and it stops behind the step that runs when the person leaves. Both begin with the last known apps, so Manage shows them at once. Only a look that could read every place with apps replaces them.
- The window has the colour of the app before the page is there.

Nothing moves for a person who prefers less motion.

## Capabilities

### New Capabilities

- `apps-in-sight`: what a screen shows of the apps while the engine works, and how it changes.

### Modified Capabilities

- `profile-contents-inspection`: the contents of a save stand on the board of the setup, and the button "About" beside a save has the rest. The change `fix-profile-contents-accuracy` is archived before this one.
- `windows-settings-presentation`: the button "About" beside a save names the settings of Windows in a group of their own. The tabs and count badges of "What's inside" are gone. The change `present-windows-settings` is archived before this one.

## Impact

- `src/components/app/board/`, `src/components/app/save/`, `src/components/app/setup/`, `src/components/app/manage/`
- `src/lib/known-apps.ts` keeps the last look in the database of the web view, which stays when the app closes. It holds names, packages and icons of apps, and no settings.
- No change of the engine. Its new events and fields are optional.
