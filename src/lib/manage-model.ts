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

export type Filter = 'all' | 'updates' | 'restart' | 'cannot_start' | 'held' | 'changed' | 'same' | 'apps' | 'by_hand' | 'unchecked';

const IN_FILTER: Record<Filter, (row: AppRow) => boolean> = {
  all: () => true,
  updates: (row) => row.update.kind === 'available',
  restart: (row) => row.restart !== undefined,
  cannot_start: (row) => row.update.kind === 'cannot_start',
  held: (row) => row.update.kind === 'held',
  changed: hasChanged,
  same: (row) => row.change === 'same',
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
  apps: 'Apps',
  by_hand: BY_HAND_GROUP,
  unchecked: 'Not checked',
};

/** The groups of the list. Each app is in one, so their numbers add up. `shown` are the rows after a search. */
export function groupRows({ rows, restartsUnsure }: Known, filter: Filter, shown: AppRow[] = rows): RowGroup[] {
  const nameOf = (filter: Exclude<Filter, 'all'>) => (filter === 'restart' && restartsUnsure ? 'May need a restart' : FILTER_GROUP[filter]);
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

/** What stands on a screen before a new look has said anything. */
export const seenBefore = (at: string, now: Date): string => `You see what Endstate found at ${clock(at, now)}`;

function since(iso: string | undefined, now: Date): string {
  if (!iso) return 'since your last save';
  return isToday(iso, now) ? `since ${clock(iso, now)} today` : `since ${day(iso, now)}`;
}

export type HeadingAction = 'see_changes' | 'save' | 'show_all';

export interface Heading {
  title: string;
  /** The restart that is due when the title says something else. It stands before `sub`. */
  due?: string;
  sub?: string;
  action?: HeadingAction;
  /** The words of the button that puts all changes into the save, or that accepts the ones that are in it. */
  keep?: string;
  /** Nobody answered about updates, and the main button asks again. */
  asks?: boolean;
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

const MAY_NEED_RESTART = 'A restart may still be needed';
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

/** Nobody could say anything about updates, and nothing else about them is known. */
const hasNoAnswer = (known: Known): boolean => known.updates === 'failed' && !known.installer && known.counts.updates === 0 && waitingUpdates(known) === null;

export function headingFor(known: Known, { filter, query, now, windows = false, list }: Shown): Heading {
  const { counts, rows } = known;
  if (oneLine(query)) {
    const found = appsIn(filterRows([...rows, ...known.programs], filter, query));
    if (found) return { title: `${formatCount(found, 'app')} found`, action: filter === 'all' ? undefined : 'show_all' };
    return filter === 'all'
      ? { title: 'No app found', sub: `No app here is called ${quotedName(shortName(query))}` }
      : { title: 'No app found', sub: `No app in this group is called ${quotedName(shortName(query))}`, action: 'show_all' };
  }
  if (filter !== 'all') return groupHeading(filter, known, now, windows);
  if (rows.length === 0) return { title: known.programs.length > 0 ? 'No apps from a package manager' : 'No apps found' };

  const changes = changesHeading(known, now);
  if (hasNoAnswer(known)) return { title: 'No answer about updates', sub: known.updatesError || 'Endstate does not know why', asks: true };
  if (known.waiting) return { title: 'Checking for updates', sub: waitingLine(known.waiting, rows, now) };
  // The updates of one package manager do not wait for the others. A line below says who still looks.
  if (known.updates === 'looking' && counts.updates > 0) return { title: canBeUpdated(counts.updates), due: restartLine(known) || undefined, ...changes };
  if (known.updates === 'looking') {
    return { title: 'Checking for updates', ...(known.save === 'compared' ? { sub: 'You can already click any app' } : changes) };
  }
  if (list && known.updates === 'answered' && counts.here > 0) {
    return { title: `Your ${formatCount(counts.here, 'app')}`, due: restartLine(known) || undefined, sub: `Click an app to manage it${list.ticks ? ', or tick several' : ''}` };
  }
  const here = counts.here > 0 && known.programs.length === 0 ? `${formatCount(counts.here, 'app')} on this computer` : 'Your apps';
  const title = known.updates === 'answered' ? updatesTitle(known) : waitingUpdates(known) ?? here;
  return { title, due: (counts.updates > 0 && restartLine(known)) || undefined, ...changes };
}

function updatesTitle(known: Known): string {
  if (known.counts.updates > 0) return canBeUpdated(known.counts.updates);
  const waiting = waitingUpdates(known);
  if (waiting) return waiting;
  if (known.everythingUpToDate) return 'Everything is up to date';
  return known.nothingToUpdate ? 'Nothing to update' : 'No updates found';
}

/** Why the save says nothing about new apps and versions, or null when it does. */
function noComparison({ save }: Known): { why: string; action?: HeadingAction } | null {
  switch (save) {
    case 'unreadable': return { why: 'Save again, and you also see what changes', action: 'save' };
    case 'older': return { why: 'Your save is from an older Endstate. Save again to see changes.', action: 'save' };
    case 'other_computer': return { why: 'Your save is from another computer' };
    case 'computer_unknown': return { why: 'Endstate cannot tell whether your save is of this computer. Save again to see changes.', action: 'save' };
    case 'not_comparable': return { why: 'Your save could not be compared with this computer' };
    default: return null;
  }
}

/** What changed since the save, as the line below the heading. */
function changesHeading(known: Known, now: Date): Omit<Heading, 'title'> {
  const { save, counts, savedAt } = known;
  if (save === 'none') return { sub: 'Save this computer, and you also see what changes', action: 'save' };
  const not = noComparison(known);
  if (not?.action) return { sub: not.why, action: not.action };
  if (not) {
    // Only what is missing can be told from such a save.
    if (counts.changed === 0) return { sub: save === 'other_computer' ? `${not.why}, so changes do not show` : not.why };
    return { sub: `${not.why}. ${counts.changed} of its apps ${counts.changed === 1 ? 'is' : 'are'} not here.`, action: 'see_changes' };
  }
  if (counts.changed > 0) {
    const sub = `${formatCount(counts.changed, 'change')} ${since(savedAt, now)}${whereChangesAre(known)}`;
    return canSave(known) ? { sub, keep: 'Save them' } : { sub, action: 'see_changes' };
  }
  if (known.nothingCompared) return { sub: 'Your apps were not checked against your save' };
  return { sub: `${known.nothingChanged ? 'Nothing changed' : 'No changes found'} ${since(savedAt, now)}` };
}

function groupHeading(filter: Exclude<Filter, 'all'>, known: Known, now: Date, windows: boolean): Heading {
  const { counts, savedAt } = known;
  const back = { action: 'show_all' as const };
  switch (filter) {
    case 'updates':
      if (counts.updates > 0) return { title: canBeUpdated(counts.updates), sub: 'A new version is out', ...back };
      if (known.updates === 'looking') return { title: 'Checking for updates', ...back };
      return { title: known.updates === 'answered' ? waitingUpdates(known) ?? 'No updates found' : 'Updates were not checked', ...back };
    case 'restart': {
      const title = restartLine(known);
      // Windows does not start anew when a person switches the computer off and on.
      return { title: title ?? 'No app waits for a restart', sub: title && windows ? 'Choose Restart, not Shut down' : undefined, ...back };
    }
    case 'cannot_start':
      return counts.cannotStart > 0 ? { title: cannotBeUpdated(counts.cannotStart), sub: 'Click an app to see why', ...back } : { title: 'No update is left out', ...back };
    case 'changed': {
      if (known.save === 'none') return { title: 'No save yet', sub: 'Save this computer, and changes show up here', action: 'save' };
      const not = noComparison(known);
      if (not) {
        const title = counts.changed > 0 ? `${formatCount(counts.changed, 'app')} not here`
          : known.save === 'unreadable' ? 'Your save could not be read' : 'Not checked against your save';
        return { title, sub: not.why, action: not.action ?? 'show_all' };
      }
      if (known.nothingCompared) return { title: 'Not checked against your save', ...back };
      if (counts.changed === 0) return { title: changesHeading(known, now).sub!, ...back };
      const where = whereChangesAre(known).replace(/^(, | is | are )/, '');
      return {
        title: `${formatCount(counts.changed, 'change')} ${since(savedAt, now)}`,
        sub: where ? where[0].toUpperCase() + where.slice(1) : 'Different from your save',
        keep: canSave(known) ? 'Save them all' : known.keeping?.inSave.size ? 'Keep them all' : undefined,
        ...back,
      };
    }
    case 'held':
      return { title: counts.held === 1 ? '1 app stays on its version' : `${counts.held} apps stay on their version`, sub: 'You asked to keep it that way', ...back };
    case 'same':
      return { title: `${formatCount(counts.same, 'app')} as you saved ${counts.same === 1 ? 'it' : 'them'}`, sub: 'The same as in your save', ...back };
    case 'apps':
      return { title: formatCount(counts.all - counts.byHand, 'app'), ...back };
    case 'by_hand':
      if (counts.byHand === 0) return { title: 'No app that you update by hand', ...back };
      return {
        title: `${formatCount(counts.byHand, 'app')} ${BY_HAND_COUNT}`,
        sub: `${counts.byHand === 1 ? 'It comes straight from its maker' : 'They come straight from their makers'}. Endstate still saves the settings.`, ...back,
      };
    case 'unchecked':
      if (counts.unchecked === 0) return { title: 'No app without an answer', ...back };
      return { title: `${formatCount(counts.unchecked, 'app')} not checked`, sub: 'Click an app to see why', ...back };
  }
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

/** What failed, by name, or null when nothing did. */
/** `inTitle`: the title says already that nobody answered about updates. */
export function notReadLine({ saveError, unread, unasked, updates, updatesError, installer, keeping }: Known, now: Date, inTitle = false): string | null {
  const lines: string[] = [];
  if (saveError !== undefined) lines.push(saveError ? `Your save could not be read: ${saveError}` : 'Your save could not be read.');
  // An installer that is in the way has its own sentence below.
  if (keeping?.notSaved && !installer) lines.push(keeping.notSaved.installer ? installerLine(keeping.notSaved.installer, now) : `Your changes were not saved: ${problemText(keeping.notSaved)}`);
  if (unread.length) lines.push(`Not read: ${named(unread)}.`);
  if (installer) lines.push(installerLine(installer, now));
  else if (updates === 'failed' && !inTitle) lines.push(`Updates were not checked: ${updatesError}`);
  if (updates === 'unsupported') lines.push('Updates were not checked: this version of Endstate cannot look for them. Update Endstate and try again.');
  if (unasked.length) lines.push(`Not checked for updates: ${named(unasked)}.`);
  return lines.length ? lines.join(' ') : null;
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

/** What the engine waits for. Its event has no name, so `apps` are the ones on the screen. */
export function waitingLine({ app, since }: Wait, apps: Array<{ source: string; ref: string; name: string }>, now: Date): string {
  const name = app && (apps.find((one) => appKey(one) === appKey(app))?.name ?? shortName(app.ref));
  if (!name) return 'Waiting for another run of Endstate to finish';
  return `Waiting for the update of ${quotedName(name)}${since ? `, running since ${clock(since, now)}` : ''}`;
}

/** An update that nobody saw the end of. */
export const cutOffLine = ({ name }: CutOff): string => `The update of ${quotedName(name)} was interrupted. Check that the app works.`;

/** Apps that a button for all updates leaves out for the same reason. */
export interface LeftOut {
  names: string[];
  why: string;
}

/** The apps that a button for all updates leaves out because nobody can start them. */
export function leftOutOf({ rows }: Known): LeftOut[] {
  const byReason = new Map<string, Map<string, string>>();
  for (const row of rows) {
    if (row.update.kind !== 'cannot_start') continue;
    const why = whyNoStart(row.update.reason);
    byReason.set(why, (byReason.get(why) ?? new Map()).set(appKey(row), row.name));
  }
  return [...byReason].map(([why, names]) => ({ why, names: [...names.values()] }));
}

/** What Endstate does not look at by its own rule. Nothing failed, so this is no warning. */
export function notLookedAtLine({ notScanned, notLookedAt, systemPackages, keeping }: Known): string | null {
  const lines: string[] = [];
  if (notScanned.length) lines.push(`Endstate did not read ${notScanned.map(sourceInList).join(', ')}.`);
  if (notLookedAt.length) lines.push(`Endstate does not look for updates from ${notLookedAt.map(sourceInList).join(', ')}.`);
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
  return note ? `${note}, not all checked` : 'Not checked';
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
  if (isUnchecked(row)) parts.push('not checked');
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

function lookSentence({ update, version }: AppRow): string {
  const out = 'available' in update && update.available ? `Version ${versionInText(update.available)} is out` : 'A new version is out';
  switch (update.kind) {
    case 'available': return out;
    case 'restart': return `${update.available ? `Version ${versionInText(update.available)}` : 'An update'} waits for a restart of the computer`;
    case 'cannot_start': return `${out}. ${whyNoStart(update.reason)}`;
    case 'held': return `Stays on ${version ? versionInText(version) : 'its version'}. ${out}`;
    case 'needed': return `Endstate works with this app and does not update it here${update.offered ? `. ${out}` : ''}`;
    case 'looking': return 'Checking';
    case 'none': return 'No update found';
    case 'by_hand': return 'You update this app by hand';
    case 'with_endstate': return 'Updates come with Endstate';
    case 'gone': return 'Not on this computer';
    case 'only_seen': return 'Not checked';
    case 'not_checked': return update.why ? `Not checked: ${update.why}` : 'Not checked';
  }
}

/** Where the app came from, for the card, or null when the engine only knows that it is there. */
export function placeOf(row: AppRow): string | null {
  if (['other', 'by_hand', ''].includes(row.source)) return null;
  const name = sourceName(row.source);
  return name.charAt(0).toUpperCase() + name.slice(1);
}
