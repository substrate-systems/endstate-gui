## Why

A save can name the extensions of an editor and the command-line tools that a person added with npm, pipx, uv, Cargo, Go and .NET. The app says nothing of them, so a person on a new computer does not learn that they can come too, which of them came, and which ones are left to do by hand.

## What Changes

- The set-up page offers them in one line with a switch, and each can be left out. A tool whose name would go to a public shop comes only when the person ticks it. An editor has its own extensions on its card.
- A run installs what has a tick. The result says what came, and names the rest under “Left for you”, grouped by the reason.
- The save page counts extensions with their editor, and the receipt says how many extensions and tools are in the file.
- Undo and the history name them.
- All of it shows only when the engine announces `features.additions`.

## Capabilities

### New Capabilities

- `added-extensions-and-tools`: what the app shows of the extensions and tools that a person added, and what it asks the engine to install and to take back.

## Impact

The app gives the option `--install-added` to `apply` and reads `additions[]` of `capture`, `apply` and `rollback`. No command of the app's own engine bridge changes. An older engine gets the screens of today.

Not part of this change: taking an addition out of a save, and the extensions of more than one profile of an editor.
