/**
 * The words of the screen "Manage this computer". They say what `manage-known` knows, and decide nothing.
 */

import { appKey } from './answer-shape';
import { PARTS_TITLE } from './app-part';
import { problemText, type LongInstaller, type Wait } from './ask-engine';
import type { CutOff, SourceAnswer } from './manage-answer';
import { appsIn, groupOf, hasChanged, isUnchecked, whyFailed, type AppRow, type Group, type Known } from './manage-known';
import { BY_HAND_COUNT, BY_HAND_GROUP, CANNOT_START, sourceInList, sourceName, wordFor } from './manage-names';
import { formatCount } from './pluralize';
import { joinPhrases } from './settings-kind';
import { asLine, oneLine, quotedName, shortName } from './setup-text';

export type Filter = 'all' | 'updates' | 'restart' | 'cannot_start' | 'held' | 'changed' | 'same' | 'here' | 'none' | 'apps' | 'by_hand' | 'unchecked';

const IN_FILTER: Record<Filter, (row: AppRow) => boolean> = {
  all: () => true,
  updates: (row) => row.update.kind === 'available',
  restart: (row) => row.restart !== undefined,
  cannot_start: (row) => row.update.kind === 'cannot_start',
  held: (row) => row.update.kind === 'held',
  changed: hasChanged,
  same: (row) => row.change === 'same',
  here: (row) => row.installed === true,
  none: (row) => row.update.kind === 'none',
  apps: (row) => !row.manual && row.update.kind !== 'only_seen',
  by_hand: (row) => row.manual,
  // For updates or against the save. The card says which.
  unchecked: isUnchecked,
};

export function filterRows(rows: AppRow[], filter: Filter, query: string): AppRow[] {
  const wanted = oneLine(query).toLowerCase();
  return rows.filter((row) => IN_FILTER[filter](row)
    && (!wanted || row.name.toLowerCase().includes(wanted) || !!row.maker?.toLowerCase().includes(wanted)));
}

export interface RowGroup {
  id: string;
  title: string;
  rows: AppRow[];
}

/** "Can be updated, 6" */
export const groupTitle = ({ title, rows }: RowGroup): string => `${title}, ${appsIn(rows)}`;

const FILTER_GROUP: Record<Exclude<Filter, 'all'>, string> = {
  updates: 'Can be updated',
  restart: 'Need a restart',
  cannot_start: 'Cannot be updated now',
  held: 'Stay on their version',
  changed: 'Changed',
  same: 'As you saved them',
  here: 'On this computer',
  none: 'No update found',
  apps: 'Apps',
  by_hand: BY_HAND_GROUP,
  unchecked: 'Not checked',
};

/** The groups of the list. Each app is in one, so their numbers add up. `shown` are the rows after a search. */
export function groupRows({ rows, restartsUnsure }: Known, filter: Filter, shown: AppRow[] = rows): RowGroup[] {
  const nameOf = (filter: Exclude<Filter, 'all'>) => (filter === 'restart' && restartsUnsure ? 'May need a restart' : filter === 'unchecked' ? startsBig(uncheckedWords(rows)) : FILTER_GROUP[filter]);
  if (filter !== 'all') return shown.length ? [{ id: filter, title: nameOf(filter), rows: shown }] : [];
  const elsewhere = (test: (row: AppRow) => boolean, group: Group) => rows.some((row) => test(row) && groupOf(row) !== group);
  const titles: Record<Group, string> = {
    updates: FILTER_GROUP.updates,
    restart: FILTER_GROUP.restart,
    cannot_start: FILTER_GROUP.cannot_start,
    changed: elsewhere(hasChanged, 'changed') ? 'Other changes' : 'Changed',
    apps: elsewhere((row) => !row.manual, 'apps') ? 'Other apps' : 'Apps',
    by_hand: BY_HAND_GROUP,
    parts: PARTS_TITLE,
    only_seen: 'Also on this computer',
  };
  return (Object.keys(titles) as Group[])
    .map((id) => ({ id, title: titles[id], rows: shown.filter((row) => groupOf(row) === id) }))
    .filter((group) => group.rows.length > 0);
}

/** "4 May", with the year when it is another one. */
export function day(iso: string, now: Date): string {
  const date = new Date(iso);
  const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year }).format(date);
}

const isToday = (iso: string, now: Date) => new Date(iso).toDateString() === now.toDateString();

/** "15:55", with the day when it is not today. */
export function clock(iso: string, now: Date): string {
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  return isToday(iso, now) ? time : `${time} on ${day(iso, now)}`;
}

/** "today at 15:55", or "on 14 Dec at 15:55". */
export function momentOf(iso: string, now: Date): string {
  const at = new Date(iso);
  return `${isToday(iso, now) ? 'today' : `on ${day(iso, now)}`} at ${clock(iso, at)}`;
}

/** Whose apps stand on a screen until a new look has ended: "You see your apps from 15:04", and of another day "from 30 Dec". */
export const seenBefore = (at: string, now: Date): string => `You see your apps from ${isToday(at, now) ? clock(at, now) : day(at, now)}`;
/** Below the title of a look that has no apps of an earlier one to show. */
export const NOTHING_CHANGES = 'Nothing on this computer changes';

function since(iso: string | undefined, now: Date): string {
  if (!iso) return 'since your last save';
  return isToday(iso, now) ? `since ${clock(iso, now)} today` : `since ${day(iso, now)}`;
}

/** `look`: the engine looks again, because something did not answer. */
export type HeadingAction = 'see_changes' | 'save' | 'show_all' | 'look';

export interface Heading {
  title: string;
  /** The one line below it. */
  sub?: string;
  /** Something failed. */
  warns?: boolean;
  /** The one small button at the end of the line. */
  action?: HeadingAction;
  /** The words of the button that puts all changes into the save, or that accepts the ones that are in it. It is the one of the line then. */
  keep?: string;
}

/** Where the changes are, after "6 changes since 14 Dec". */
function whereChangesAre({ rows, counts, keeping }: Known): string {
  if (!keeping) return '';
  const [inSave, toSave] = [keeping.inSave, keeping.toSave].map((keys) => appsIn(rows.filter((row) => keys.has(row.key))));
  if (toSave === counts.changed) return `${toSave === 1 ? ' is' : ' are'} not in your save yet`;
  if (toSave > 0) return `, ${toSave} not in your save yet`;
  if (inSave === 0) return '';
  return `, ${inSave === counts.changed ? '' : `${inSave} `}already in your save`;
}

/** Whether "Save them" can put something into the save. */
const canSave = ({ keeping }: Known) => !!keeping && keeping.toSave.size + keeping.unsure.size > 0;

const canBeUpdated = (count: number): string => `${formatCount(count, 'app')} can be updated`;
const cannotBeUpdated = (count: number) => `${formatCount(count, 'app')} cannot be updated now`;
export const needRestart = (count: number): string => `Restart the computer to finish ${formatCount(count, 'update')}`;

/** Windows does not start anew when a person switches the computer off and on. */
const RESTART_NOTE = 'Choose Restart, not Shut down';
export const MAY_NEED_RESTART = 'A restart may still be needed';
/** What the look knows about a restart of the computer, or null when none is due. */
export const restartLine = ({ counts, restartsUnsure }: Pick<Known, 'counts' | 'restartsUnsure'>): string | null =>
  (counts.restart === 0 ? null : restartsUnsure ? MAY_NEED_RESTART : needRestart(counts.restart));
/** The same on the door of the start screen, where there is little room. */
export const restartOnDoor = ({ counts, restartsUnsure }: Pick<Known, 'counts' | 'restartsUnsure'>): string | null =>
  (counts.restart === 0 ? null : restartsUnsure ? MAY_NEED_RESTART : `Restart to finish ${formatCount(counts.restart, 'update')}`);

/** The title of the updates that nobody can start now, or null without any. */
const waitingUpdates = (known: Known): string | null => restartLine(known) ?? (known.counts.cannotStart > 0 ? cannotBeUpdated(known.counts.cannotStart) : null);

interface Shown {
  filter: Filter;
  /** The list, and whether its apps have a tick. */
  list?: { ticks: boolean };
  query: string;
  now: Date;
  windows?: boolean;
}

/** So many apps a search names in its line. */
const NAMED = 3;

/**
 * The title says how it stands with all apps, and a count or a search changes only the line below it. Only the apps that
 * a person updates by hand have a title of their own.
 */
export function headingFor(known: Known, { filter, query, now, windows = false, list }: Shown): Heading {
  const { counts, rows } = known;
  if (oneLine(query)) return { title: titleOf(known, list), ...searchLine(known, filter, query) };
  if (filter === 'by_hand' && counts.byHand > 0) {
    const one = counts.byHand === 1;
    const saved = rows.every((row) => !row.manual || row.settingsSaved) ? `. Endstate still saves ${one ? 'its' : 'their'} settings` : '';
    return { title: `${formatCount(counts.byHand, 'app')} ${BY_HAND_COUNT}`, sub: `${one ? 'It comes straight from its maker' : 'They come straight from their makers'}${saved}` };
  }
  const title = titleOf(known, list);
  if (filter !== 'all') return { title, ...groupLine(filter, known, title, now, windows) };
  if (rows.length === 0) return { title };

  if (known.waiting) return { title, sub: known.waiting.app ? waitingLine(known.waiting, rows, now) : GOES_ON };
  const changes = changesLine(known, now);
  const due = restartLine(known);
  if (due) {
    if (title === due) return windows ? { title, sub: RESTART_NOTE } : { title, ...changes };
    if (!changes.keep) return { title, sub: due };
  }
  // The updates of one package manager do not wait for the others.
  if (known.updates === 'looking' && counts.updates === 0 && known.save !== 'unreadable') return { title, sub: 'You can already click any app' };
  if (list && known.updates === 'answered' && counts.here > 0 && !changes.warns) {
    return { title, sub: `Click an app to manage it${list.ticks ? ', or tick several' : ''}` };
  }
  return { title, ...changes };
}

export const WAITING_TITLE = 'Waiting for another run of Endstate';
/** Below that title, when nobody says what the other run does. */
export const GOES_ON = 'This screen goes on by itself when it is finished';
/** When the run that is waited for has no name. */
const FOR_A_RUN = 'Waiting for another run of Endstate to finish';
/** The line below `WAITING_TITLE`. It does not say the title again. */
export const belowWaiting = (line: string): string => (line === FOR_A_RUN ? GOES_ON : line);

function titleOf(known: Known, list: Shown['list']): string {
  const { counts, rows, programs } = known;
  if (rows.length === 0) return programs.length > 0 ? 'No apps from a package manager' : 'No apps found';
  if (known.waiting) return WAITING_TITLE;
  if (list && known.updates === 'answered' && counts.here > 0) return `Your ${formatCount(counts.here, 'app')}`;
  if (counts.updates > 0) return canBeUpdated(counts.updates);
  if (known.updates === 'looking') return 'Checking for updates';
  const waiting = waitingUpdates(known);
  if (waiting) return waiting;
  if (known.updates !== 'answered' || known.nobodyAnswered) return counts.here > 0 ? `${formatCount(counts.here, 'app')} on this computer` : 'Your apps';
  if (known.everythingUpToDate) return 'Everything is up to date';
  return known.nothingToUpdate ? 'Nothing to update' : 'No updates found';
}

/** The line below the title, with its button. */
export type Line = Omit<Heading, 'title'>;

function searchLine(known: Known, filter: Filter, query: string): Line {
  const found = filterRows([...known.rows, ...known.programs], filter, query);
  const names = [...new Map(found.map((row) => [appKey(row), row.name])).values()];
  if (names.length > 0) return { sub: `${formatCount(names.length, 'app')} found${names.length <= NAMED ? `: ${names.join(', ')}` : ''}` };
  const called = quotedName(shortName(query));
  return filter === 'all' ? { sub: `No app here is called ${called}` } : { sub: `No app in this group is called ${called}`, action: 'show_all' };
}

/** With the reason of the engine: a drive that is away needs no new save. */
const cannotReadSave = (why?: string) => asLine(`Your save can’t be read, so changes are not shown${why ? `. ${why}` : ''}`);

/** Why the save says nothing about new apps and versions, or null when it does. */
function noComparison({ save, saveError, counts }: Known): Line | null {
  switch (save) {
    case 'unreadable': return { sub: cannotReadSave(saveError), warns: true, action: 'save' };
    case 'older': return { sub: 'Your save is from an older Endstate. Save again to see changes', action: 'save' };
    case 'other_computer': return {
      // Only what is missing can be told from such a save.
      sub: counts.changed > 0 ? `Your save is from another computer. ${counts.changed} of its apps ${counts.changed === 1 ? 'is' : 'are'} not here` : 'Your save is from another computer, so changes are not shown',
      action: 'save',
    };
    case 'computer_unknown': return { sub: 'Endstate cannot tell whether your save is of this computer. Save again to see changes', action: 'save' };
    case 'not_comparable': return { sub: 'Your save could not be compared with this computer' };
    default: return null;
  }
}

/** What changed since the save. */
function changesLine(known: Known, now: Date): Line {
  const { save, counts, savedAt } = known;
  // The button for it stands below the apps.
  if (save === 'none') return { sub: 'Click any app to manage it. Save this computer, and you also see what changes' };
  const not = noComparison(known);
  if (not) return not;
  if (counts.changed > 0) {
    const sub = `${formatCount(counts.changed, 'change')} ${since(savedAt, now)}${whereChangesAre(known)}`;
    return canSave(known) ? { sub, keep: 'Save them' } : { sub, action: 'see_changes' };
  }
  if (known.nothingCompared) return { sub: 'Your apps were not checked against your save' };
  return { sub: `${known.nothingChanged ? 'Nothing changed' : 'No changes found'} ${since(savedAt, now)}` };
}

/** What a group says when nothing is in it. */
const nothing = (sub: string): Line => ({ sub, action: 'show_all' });

/** The line while a person looks at one group. `title` is the title above it, which can say a part of it already. */
function groupLine(filter: Exclude<Filter, 'all'>, known: Known, title: string, now: Date, windows: boolean): Line {
  const { counts, savedAt } = known;
  const both = (...parts: Array<string | null>) => ({ sub: parts.filter((part) => part && part !== title).join('. ') });
  switch (filter) {
    case 'updates':
      if (counts.updates > 0) return both(canBeUpdated(counts.updates), 'A new version is out');
      if (known.updates === 'looking') return nothing('Endstate still looks for updates');
      return nothing(waitingUpdates(known) ?? (known.updates === 'answered' && !known.nobodyAnswered ? 'No updates found' : 'Updates were not checked'));
    case 'restart': return counts.restart > 0 ? both(restartLine(known), windows ? RESTART_NOTE : null) : nothing('No app waits for a restart');
    case 'cannot_start': return counts.cannotStart > 0 ? both(cannotBeUpdated(counts.cannotStart), 'Click an app to see why') : nothing('No update is left out');
    case 'changed': {
      if (known.save === 'none') return { sub: 'Save this computer, and changes show up here' };
      const not = noComparison(known);
      if (not) return not;
      if (known.nothingCompared) return nothing('Not checked against your save');
      if (counts.changed === 0) return nothing(changesLine(known, now).sub!);
      return {
        sub: `${counts.changed === 1 ? 'This is' : 'These are'} different from your save${savedAt ? ` of ${day(savedAt, now)}` : ''}${whichAreInIt(known)}`,
        keep: canSave(known) ? 'Save them all' : known.keeping?.inSave.size ? 'Keep them all' : undefined,
      };
    }
    case 'held': return counts.held > 0 ? both(counts.held === 1 ? '1 app stays on its version' : `${counts.held} apps stay on their version`, 'You asked to keep it that way') : nothing('No app stays on its version');
    case 'same': return counts.same > 0 ? both(`${formatCount(counts.same, 'app')} as you saved ${counts.same === 1 ? 'it' : 'them'}`) : nothing('No app is as you saved it');
    case 'here': return both(`${formatCount(counts.here, 'app')} on this computer`, 'Click any app to manage it');
    case 'none': return both(`${formatCount(counts.none, 'app')} without an update`, 'Endstate looked, and found no new version');
    case 'apps': return both(formatCount(counts.all - counts.byHand - known.programs.length, 'app'), 'Click an app to manage it');
    case 'by_hand': return nothing('No app that you update by hand');
    case 'unchecked': return counts.unchecked > 0 && isOnlyOf(known) ? { sub: `${counts.unchecked === 1 ? 'It comes' : 'They come'} from ${fromSource(known.notLookedAt[0])}. Endstate does not look for updates there` } : counts.unchecked > 0 ? both(`${formatCount(counts.unchecked, 'app')} ${uncheckedWords(known.rows)}`, known.notLookedAt.length > 0 ? leavesOut(known.notLookedAt) : 'Click an app to see why') : nothing('No app without an answer');
  }
}

/** Whether the save has the changes, after "These are different from your save of 14 Dec". */
function whichAreInIt({ rows, counts, keeping }: Known): string {
  if (!keeping) return '';
  const [inSave, toSave] = [keeping.inSave, keeping.toSave].map((keys) => appsIn(rows.filter((row) => keys.has(row.key))));
  if (inSave === counts.changed) return inSave === 1 ? '. The new one is already in it' : '. The new ones are already in it';
  if (toSave === counts.changed) return toSave === 1 ? '. It is not in it yet' : '. They are not in it yet';
  if (toSave > 0) return `. ${toSave} of them ${toSave === 1 ? 'is' : 'are'} not in it yet`;
  return inSave > 0 ? `. ${inSave} of them ${inSave === 1 ? 'is' : 'are'} already in it` : '';
}

function named(sources: SourceAnswer[]): string {
  return sources.map(({ source, reason, remotes }) => {
    const why = whyFailed(reason);
    const name = remotes?.length ? `${remotes.join(', ')} in ${sourceInList(source)}` : sourceInList(source);
    return why ? `${name} (${why})` : name;
  }).join(', ');
}

/** Who still looks for updates while others have answered, or null when nobody does. */
export const stillLooksLine = ({ stillLooks = [] }: Known): string | null =>
  (stillLooks.length === 0 ? null : `Still looking for updates from ${joinPhrases(stillLooks.map(sourceInList))}`);

export const startsBig = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Which sources did not say whether there are updates, and what that means for the apps. */
function unaskedLine({ unasked, nobodyAnswered, rows }: Known): string {
  if (nobodyAnswered && unasked.every(({ reason }) => reason === 'unreachable')) return 'No source for updates could be reached';
  const [{ source, reason, remotes }, ...others] = unasked;
  if (others.length > 0 || remotes?.length) return `Not checked for updates: ${named(unasked)}`;
  const count = appsIn(rows.filter((row) => row.source === source && row.update.kind === 'not_checked'));
  return `${startsBig(sourceInList(source))} ${whyFailed(reason) ?? 'did not answer'}${count > 0 ? ', so its apps are not checked' : ''}`;
}

/** What failed, by name, with the button for another try, or null when nothing did. It stands in the line below the title. */
export function notReadLine(known: Known, now: Date): Line | null {
  const { save, unread, unasked, updates, updatesError, installer, keeping } = known;
  const lines: string[] = [];
  // An installer that is in the way has its own sentence below.
  if (keeping?.notSaved && !installer) lines.push(keeping.notSaved.installer ? installerLine(keeping.notSaved.installer, now) : `Your changes were not saved: ${problemText(keeping.notSaved)}`);
  if (unread.length) lines.push(`Not read: ${named(unread)}`);
  if (installer) lines.push(installerLine(installer, now));
  else if (updates === 'failed') lines.push(updatesError ? `Updates were not checked: ${updatesError}` : 'Updates were not checked, and Endstate does not know why');
  if (updates === 'unsupported') lines.push('Updates were not checked: this version of Endstate cannot look for them. Update Endstate and try again');
  if (unasked.length) lines.push(unaskedLine(known));
  if (lines.length === 0) return null;
  if (save === 'unreadable') lines.push(cannotReadSave(known.saveError));
  return { sub: asLine(lines.map((line) => line.replace(/\.$/, '')).join('. ')), warns: true, action: updates === 'unsupported' ? undefined : 'look' };
}

/** The sources of Windows. Only they can wait for a person, in a window of the system or of an installer. */
// nosemgrep: ep-word-set-hint-js -- sources that the engine names, not free text
const CAN_ASK = ['winget', 'msstore', 'chocolatey'];

/**
 * An installer that runs for so long that the engine starts nothing else. It may wait in a window that nobody saw.
 * `was`: for the record of a run, which stands on the screen when the installer has long ended.
 */
export function installerLine({ source, name, since }: LongInstaller, now: Date, verb: 'is' | 'was' = 'is'): string {
  const window = CAN_ASK.includes(source ?? '') ? ' If Windows asks for your yes or its installer shows a window, answer it there.' : '';
  return `${quotedName(name)} ${verb} still being updated${since ? `, since ${clock(since, now)}` : ''}. A large app can take long.${window}`;
}

/** The same on the card of the app at work, which has its name. */
export const stillUpdatingLine = ({ source, since }: LongInstaller, now: Date): string =>
  `Still updating${since ? `, since ${clock(since, now)}` : ''}${CAN_ASK.includes(source ?? '') ? '. If its installer shows a window, answer it there' : ''}`;

/** What the engine waits for. Its event has no name, so `apps` are the ones on the screen. */
export function waitingLine({ app, since }: Wait, apps: Array<{ source: string; ref: string; name: string }>, now: Date): string {
  const name = app && (apps.find((one) => appKey(one) === appKey(app))?.name ?? shortName(app.ref));
  if (!name) return FOR_A_RUN;
  return `Waiting for the update of ${quotedName(name)}${since ? `, running since ${clock(since, now)}` : ''}`;
}

/** An update that nobody saw the end of. */
export const cutOffLine = ({ name }: CutOff): string => `The update of ${shortName(name)} was interrupted. Check that the app works`;

const fromSource = (source: string) => (source === 'msstore' ? 'the Microsoft Store' : sourceInList(source));
/** Each app without an answer is of one source, and Endstate does not ask that one. */
const isOnlyOf = ({ notLookedAt, rows }: Known) => notLookedAt.length === 1 && rows.every((row) => !isUnchecked(row) || row.source === notLookedAt[0]);
const leavesOut = (sources: string[]) => `Endstate does not look for updates from ${sources.map(sourceInList).join(', ')}`;

/** What Endstate does not look at by its own rule. Nothing failed, so this is no warning. */
export function notLookedAtLine({ notScanned, notLookedAt, systemPackages, keeping, counts }: Known): string | null {
  const lines: string[] = [];
  if (notScanned.length) lines.push(`Endstate did not read ${notScanned.map(sourceInList).join(', ')}.`);
  // The count "not checked" says it of its apps.
  if (notLookedAt.length && counts.unchecked === 0) lines.push(`${leavesOut(notLookedAt)}.`);
  if (keeping?.newEntries) lines.push(`Endstate could not check ${formatCount(keeping.newEntries, 'new entry', 'new entries')} in the list of installed apps.`);
  if (systemPackages === 'unknown') lines.push('Other packages of your system are not checked.');
  else if (systemPackages) lines.push(`${formatCount(systemPackages, 'other package')} of your system ${systemPackages === 1 ? 'is' : 'are'} not checked.`);
  return lines.length ? lines.join(' ') : null;
}

const MOVED_NOTE = { newer: 'Newer version', older: 'Older version' };

/** The word for a change, or null for an app that did not change. */
function changeWord(row: AppRow): string | null {
  if (row.change === 'gone') return 'Gone';
  if (row.change === 'new') return 'New';
  if (row.change === 'moved') return row.direction ? MOVED_NOTE[row.direction] : 'Other version';
  return null;
}

/** A version for a sentence. One that does not look like a version stands in quotation marks. */
export const versionInText = (version: string): string => (/^[\w.+~:-]+$/.test(version) ? version : quotedName(version));

/** Why nobody can start an update that the engine found. */
const whyNoStart = (reason: string) => wordFor(CANNOT_START, reason) ?? 'Endstate cannot install its new version now';

/** What was not checked of these apps. An app can be as it is in the save, while nobody looked for its updates. */
export function uncheckedWords(rows: readonly AppRow[]): string {
  const apps = rows.filter(isUnchecked);
  const [updates, save] = [apps.filter(({ update }) => update.kind === 'not_checked').length, apps.filter(({ change }) => change === 'not_checked').length];
  if (save === 0) return 'not checked for updates';
  if (updates === 0) return 'not checked against your save';
  return updates === apps.length && save === apps.length ? 'not checked' : 'not fully checked';
}

/** The short line under a name in the list. */
export function rowNote(row: AppRow): string {
  const changed = changeWord(row);
  const own = row.update.kind === 'restart' ? 'Needs a restart'
    : row.update.kind === 'cannot_start' ? whyNoStart(row.update.reason)
    : row.update.kind === 'available' ? (changed ? 'Also changed' : 'New version')
    : changed ?? (row.manual ? 'From its maker'
      : row.update.kind === 'held' ? `Stays on ${row.version ? versionInText(row.version) : 'its version'}`
      : row.change === 'left_out' ? 'Not in your save' : '');
  const note = row.restart !== 'maybe' ? own : own ? `${own}, may need a restart` : 'May need a restart';
  if (!isUnchecked(row)) return note;
  return note ? `${note}, not all checked` : startsBig(uncheckedWords([row]));
}

/** What a screen reader reads for an app: its name and everything that its marks say. */
export function spokenRow(row: AppRow): string {
  const parts = [row.name];
  if (row.update.kind === 'available') parts.push('can be updated');
  if (row.restart) parts.push(row.restart === 'due' ? 'needs a restart' : 'may need a restart');
  if (row.update.kind === 'cannot_start') parts.push(whyNoStart(row.update.reason));
  if (row.update.kind === 'held') parts.push('stays on its version');
  if (row.manual) parts.push(BY_HAND_COUNT);
  const changed = changeWord(row);
  if (changed) parts.push(changed.toLowerCase());
  if (isUnchecked(row)) parts.push(uncheckedWords([row]));
  if (row.change === 'left_out') parts.push('not in your save');
  return parts.join(', ');
}

const NOT_COMPARED: Record<string, string> = {
  source_failed: 'its package manager was not read',
  other_computer: 'the save is from another computer',
  older_save: 'the save is from an older Endstate',
  no_version: 'one of the two versions is not known',
  other_source: 'the app now comes from another place',
  // Not a word of the engine: `whatIsKnown` gives it.
  found_later: 'Endstate found the app only when it looked for updates',
  other_system: 'the save has no package of it for this system',
};

/** What the card says about the save, or null without a save. */
export function changeSentence(row: AppRow, { savedAt }: Pick<Known, 'savedAt'>, now: Date): string | null {
  if (!row.change) return null;
  const on = savedAt && day(savedAt, now);
  const save = on ? `your save of ${on}` : 'your save';
  const saved = row.saved?.version && versionInText(row.saved.version);
  switch (row.change) {
    case 'new': return `New since ${save}.`;
    case 'gone': return saved ? `Gone. Version ${saved} is in ${save}.` : `Gone. It is in ${save}.`;
    case 'same': return `The same as in ${save}.`;
    case 'left_out': return 'Not in your save. You left it out.';
    case 'moved': {
      const word = row.direction === 'newer' ? 'Newer' : row.direction === 'older' ? 'Older' : 'Another version';
      const versions = saved && row.version ? `: it was ${saved} in your save and is ${versionInText(row.version)} now` : '';
      return `${word} than ${on ? `on ${on}` : 'in your save'}${versions}.`;
    }
    case 'not_checked': {
      const why = wordFor(NOT_COMPARED, row.reason);
      return why ? `Not checked against your save: ${why}.` : 'Not checked against your save.';
    }
  }
}

const WAITS: Record<string, string> = {
  undone: 'Does not have this change, because you took it back',
  may_be_left_out: 'Does not have it yet. It can be an app that you left out. Save this computer again to decide.',
};

/** What the card says about the save that the engine keeps, or null when there is nothing to say. */
export function keepingSentence(row: AppRow, { keeping }: Pick<Known, 'keeping'>): string | null {
  if (row.saved?.held && row.saved.version) return `Keeps it on ${versionInText(row.saved.version)}`;
  if (keeping?.inSave.has(row.key)) return row.change === 'new' ? 'Has it already' : 'Has this version already';
  if (!keeping?.toSave.has(row.key)) return null;
  return wordFor(WAITS, keeping.waits.get(row.key)) ?? 'Does not have this change yet';
}

/** What the card says about updates. No row in the answer is "no update found", never "up to date". */
export function updateSentence(row: AppRow): string {
  const sentence = lookSentence(row);
  return asLine(row.restart === 'maybe' ? `${sentence}. ${MAY_NEED_RESTART}` : sentence);
}

function lookSentence({ update, version, maker, settingsSaved }: AppRow): string {
  const out = 'available' in update && update.available ? `Version ${versionInText(update.available)} is out` : 'A new version is out';
  switch (update.kind) {
    case 'available': return out;
    case 'restart': return `${update.available ? `Version ${versionInText(update.available)}` : 'An update'} waits for a restart of the computer`;
    case 'cannot_start': return `${out}. ${whyNoStart(update.reason)}`;
    case 'held': return `Stays on ${version ? versionInText(version) : 'its version'}. ${out}`;
    case 'needed': return `Endstate works with this app and does not update it here${update.offered ? `. ${out}` : ''}`;
    case 'looking': return 'Checking';
    case 'none': return 'No update found';
    case 'by_hand': return `It comes straight from ${maker ?? 'its maker'}, so Endstate can’t update it for you${settingsSaved ? '. Its settings are saved like any other app’s' : ''}`;
    case 'with_endstate': return 'Updates come with Endstate';
    case 'gone': return 'Not on this computer';
    case 'only_seen': return 'Not checked';
    case 'not_checked': return update.why ? `Not checked for updates: ${update.why}` : 'Not checked for updates';
  }
}

/** "From 32.1.1 to 33.0.3", or what of it is known. */
export function newVersionLine({ update, version }: AppRow): string | null {
  const to = 'available' in update && update.available ? versionInText(update.available) : null;
  const from = version && versionInText(version);
  return to && from ? `From ${from} to ${to}` : to ? `To ${to}` : null;
}

/** Where the app came from, for the card, or null when the engine only knows that it is there. */
export function placeOf(row: AppRow): string | null {
  if (['other', 'by_hand', ''].includes(row.source)) return null;
  const name = sourceName(row.source);
  return name.charAt(0).toUpperCase() + name.slice(1);
}
