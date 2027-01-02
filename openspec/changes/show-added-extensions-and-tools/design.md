## Context

The engine gives one row for each extension and tool, with a status and a reason. A setup page has one answer of the engine, and the choices of the person. A run gets its lists from one place, `src/lib/setup-scope.ts`.

## Decisions

### One place for the rules

`src/lib/additions.ts` has the rules about the rows: which of them have a tick, which of them a run asks for, how a count reads, and how the rest is grouped. The words about undo on Windows are not there: `way-back.ts` has those before and after a run, and `setup-history-words.ts` those of the history.

### The rows of the first look stay

A look with `--only` says `waiting_for_app` for an editor that the lists leave out. The first look has no lists, so its rows say what the whole setup can do. They stay with the other facts of the file. The app works out the rest: an addition with `afterApp` is in the run only when that app is. A tick therefore needs no new look.

### Ticks

Only `can_install` has a tick. It is set at first, but not for a tool with the reason `shop_not_asked`: its name goes to a public shop once a run names it, and it can be a private one. These tools stand in one group of the list, with the “Tick all” that other lists of the app have and one sentence on where the names go. The switch of the page never sets their ticks, because that sentence is not beside it. A file that was made for others has no additions, but a person can also give away a whole save, and no answer of the engine says so. The ticks are then set as for the apps of the same save. So the line itself says “Take them only from a save you trust”, before the person opens the list. When the engine says one day whose save it is, the start of the ticks is one function.

### What the run is asked for

The app names each addition and never says `all`. The option goes to the run alone. A preview with the option would say `not_asked` for every other addition, and would give the names of tools to a public shop.

So only the run finds out that a shop does not have a tool, or does not answer. That tool stays, the setup goes on, and the result says why.

A run that gets the option says `not_asked` also for additions that Endstate never installs. The result takes the reason for those from the look.

### Words

“Extensions and tools” is the name for all of them. A count of one kind says “extensions” or “tools”. A reason is a code of the engine with words of this app.

## Risks

- A run needs at least one app or settings, because the engine refuses an empty list. With every app left out, no addition can come. The page says so.
- Extensions have their tick also in a save from someone else. The app cannot tell whose save it is, and the engine's `gui-integration-contract.md` asks for the same ticks there from 2.49.0 on, with the sentence that a person takes these rows only from a save they trust. Without the ticks a person who moves to a new computer would have to find them first. The sentence on the line is what stands against it.
- The name of an extension or a tool can be private, and the app cannot leave a name out of a save yet. The page after a save says that a file without a password names them and is to be kept private.
- The engine asks the shop for the saved version, but the newest one comes. So a tool can be confirmed by one version and come in another. The list says that the newest comes.
- The app has no undo of a run on Windows, so extensions and tools stay there. The page before the run, the result and the history say so.
