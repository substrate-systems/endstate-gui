/** The words for the saves that the engine keeps. They say what the engine reported. */

import type { ScheduleDailyRun } from '../types';
import { clock, day, installerLine, versionInText } from './manage-model';
import { sourceInList } from './manage-names';
import { formatCount } from './pluralize';
import { adviceText, quotedName } from './setup-text';
import type { Kept, NotRead, RefreshAnswer, SaveChange, SaveEntry, SavesList, UndoAnswer } from './saves-answer';
import { problemText, type Problem } from './ask-engine';
import type { SaveStep } from './use-saves';

const changes = (count: number) => formatCount(count, 'change');

/** How many changes a press on "Save them" took care of: the ones that it saved, and the ones that it accepted. */
function handled({ save }: RefreshAnswer): number {
  return new Set([...(save?.changes ?? []), ...(save?.answers ?? [])].map((change) => change.key)).size;
}

export interface StepLine {
  text: string;
  /** The save that "Undo" takes back. */
  undo?: SaveEntry;
}

/** What the last press on "Save them" did, or null while nothing came of it. After "Undo", the line has the changes again. */
export function stepLine(step: SaveStep | null): StepLine | null {
  if (step?.phase !== 'saved') return null;
  const { status, save } = step.answer;
  if (status !== 'saved' || !save) return { text: 'Nothing was saved' };
  // A save without a change of its own accepts what was in the save already.
  const text = `${save.changes.length > 0 ? 'Saved' : 'Kept'} ${changes(handled(step.answer))}`;
  return { text, undo: save.canUndo ? save : undefined };
}

/** The title while the engine works on a save. */
export const workingTitle = (what: 'save' | 'undo' | 'look') => (what === 'save' ? 'Saving your changes' : 'Taking it back');

/** Why a press on "Save them" or "Undo" did nothing. */
export function stepProblem(step: SaveStep | null, now: Date): string | null {
  if (step?.phase !== 'failed') return null;
  const { problem, what } = step;
  if (problem.installer) return installerLine(problem.installer, now);
  return `${what === 'save' ? 'Your changes were not saved' : 'Nothing was taken back'}: ${problemText(problem)}`;
}

const ON_SCREEN = 'Endstate saves only when you open this screen.';
const ANEW = 'Turn this off and on again';
/** Why this computer starts no daily run, and what to do. The remedy of the engine comes first, unless it is a command to type. */
const NO_DAILY_RUN: ReadonlyMap<string, readonly [why: string, next: string]> = new Map([
  ['NOT_REGISTERED', ['There is no daily run on this computer.', `${ANEW} to set it up.`]],
  ['NOT_STARTED', ['Somebody turned the daily run off outside Endstate.', `${ANEW} to start it.`]],
  ['OLDER_PROGRAM', ['The daily run starts an older Endstate, or one that is gone.', `${ANEW} to repair it.`]],
  ['STATE_DIRECTORY_UNAVAILABLE', ['The folder of the daily run is not here, for example because its drive is away.', 'Connect the drive, or turn this off and on again.']],
  ['OWNERSHIP_CONFLICT', ['Something else has the name of the daily run, and Endstate leaves it as it is.', '']],
  ['OTHER_ACCOUNT', ['The daily run belongs to another account of this computer.', 'Turn it off there first, then turn this off and on again.']],
  ['ACCOUNT_UNKNOWN', ['Windows cannot say now whose the daily run is, so Endstate leaves it as it is.', 'Try again when this computer reaches the network of its accounts.']],
  ['LOCK_FAILED', ['Another run of Endstate was at work.', `${ANEW} in a moment.`]],
]);

/** What the panel says about the daily run, or null when there is nothing to say. */
export function dailyLine(on: boolean, daily: ScheduleDailyRun | undefined): { text: string; warn: boolean } | null {
  // With a reason, the engine could not change or remove a daily run that works.
  if (daily?.registered && !on && daily.reason) return { text: 'Endstate could not change the daily run. It saves no changes while this is off.', warn: false };
  if (daily?.registered) return on && daily.interval === 'weekly' ? { text: 'It runs once a week', warn: false } : null;
  // The remedy of the engine for this reason names a deb, and a deb is no install on every system.
  if (daily?.reason === 'EPHEMERAL_EXECUTABLE') return { text: 'As an AppImage, Endstate saves only when you open this screen', warn: false };
  if (!on || !daily) return null;
  if (daily.registered === undefined) return { text: 'Endstate could not find out whether there is a daily run. Open this again in a moment.', warn: false };
  const [why, next] = NO_DAILY_RUN.get(daily.reason ?? '') ?? ['The daily run is not set up.', ''];
  return { text: [why, ON_SCREEN, adviceText(daily.remedy) ?? next].filter(Boolean).join(' '), warn: true };
}

/** Turning the switch on sets the daily run up, so a run that is only not there yet counts. */
const runsDaily = (on: boolean | null, daily: ScheduleDailyRun | undefined): boolean =>
  daily?.registered ? daily.interval !== 'weekly' : !daily || (!on && (daily.reason ?? 'NOT_REGISTERED') === 'NOT_REGISTERED');

/**
 * What "Keep it up to date" does. The engine writes only its own copy, so no file of the person changes. A person can
 * erase the computer on the word of this line. `where`: on the receipt the switch stands below a file.
 */
export function keepsWhat({ on, daily }: { on: boolean | null; daily?: ScheduleDailyRun }, where: 'file' | 'settings' | 'panel', windows = false): string {
  return [
    runsDaily(on, daily) ? 'Once a day, in the copy on this computer' : 'In the copy on this computer',
    where === 'file' ? 'This file stays as it is' : 'Settings only when you save',
    // The daily run cannot tell there which program is an app that the person added.
    where === 'panel' && windows && 'New apps are added when you open this screen',
  ].filter(Boolean).join('. ');
}

/** What a save by hand could not read, one sentence for each thing. */
export function notReadLines({ sources, apps, settings, notKept }: NotRead): string[] {
  const lines: string[] = [];
  if (sources.length) {
    lines.push(`${sources.map(({ source }) => sourceInList(source)).join(', ')} could not be read.${apps ? ` ${formatCount(apps, 'app')} from there ${apps === 1 ? 'is' : 'are'} in the save as before.` : ''}`);
  }
  const before = settings.filter((one) => one.savedBefore);
  const lost = settings.filter((one) => !one.savedBefore);
  const names = (list: typeof settings) => list.map((one) => quotedName(one.name)).join(', ');
  if (before.length) lines.push(`The settings of ${names(before)} could not be read. An earlier save still has them.`);
  if (lost.length) lines.push(`The settings of ${names(lost)} could not be read, and no earlier save has them.`);
  if (notKept.length) {
    const who = notKept.length > 3 ? `${notKept.length} entries` : notKept.map((name) => quotedName(name)).join(', ');
    lines.push(`${who} ${notKept.length === 1 ? 'is' : 'are'} only in your file. Endstate can know ${notKept.length === 1 ? 'it' : 'them'} under another name, or you left ${notKept.length === 1 ? 'it' : 'them'} out before.`);
  }
  return lines;
}

/** The file is good. Only "Manage this computer" does not know it, so its changes still count from the save before. */
export const notNotedLine = (problem?: Problem): string =>
  ['Your file is saved, but Endstate could not note it for “Manage this computer”.', problem && (problem.installer ? installerLine(problem.installer, new Date()) : problemText({ ...problem, cause: undefined }))].filter(Boolean).join(' ');

/** The engine refuses the file itself, and nothing in its list changes. Its reason says what is wrong with the file. */
export const cannotUseLine = (problem: Problem): string =>
  `This save can't be used for “Manage this computer”. The saves there stay as they are. ${problemText(problem)}`;

/** The program that a waiting app can be, as the engine names it. */
const leftOutProgram = ({ mayBe, madeBy }: SaveChange): string =>
  (mayBe ? `${quotedName(mayBe)}${madeBy ? ` from ${quotedName(madeBy)}` : ''}, which you left out` : 'a program that you left out');

/** An app that waits is in no list of the save. That is a doubt of Endstate, and never a choice of the person. */
function waitingLines(waiting: SaveChange[]): string[] {
  if (waiting.length === 0) return [];
  if (waiting.length > 3) return [`${waiting.length} apps are not in this save for now, because each can be a program that you left out. They come back when Endstate can tell, or when you save this computer again.`];
  return waiting.map((app) =>
    `${quotedName(app.name)} is not in this save for now, because it can be ${leftOutProgram(app)}. It comes back when Endstate can tell, or when you save this computer again.`);
}

/** What a person has to know about the copy that the engine keeps of a save by hand. */
export function keptLines(kept: Kept): string[] {
  return [
    ...(kept.saved ? [] : [notNotedLine()]),
    ...(kept.saved && !kept.newest ? ['Your file is saved. “Manage this computer” goes on with a later save.'] : []),
    ...(kept.startedOver ? ['The list of older saves could not be read, so a new one begins here. No save was deleted.'] : []),
    ...(kept.notRead ? notReadLines(kept.notRead) : []),
    ...waitingLines(kept.waiting),
  ];
}

/** "Today, 18:03" */
export function when(iso: string | undefined, now: Date): string {
  if (!iso) return 'Time not known';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isOn = (date: Date) => new Date(iso).toDateString() === date.toDateString();
  // `clock` says the time alone for a moment of the day that it is given.
  return `${isOn(now) ? 'Today' : isOn(yesterday) ? 'Yesterday' : day(iso, now)}, ${clock(iso, new Date(iso))}`;
}

/**
 * That the save is newer than the file that the person can take along, or null when it is not, or when nobody knows.
 * The engine keeps its save on this computer alone. The history is cut at its end, and a file came first.
 */
export function onlyHereLine(list: SavesList | undefined, now: Date): string | null {
  const history = list?.history ?? [];
  const newest = history.findIndex((save) => save.current);
  const file = history.findIndex((save) => save.file);
  if (newest < 0 || (file < 0 ? !history[history.length - 1].hasEarlier : file <= newest)) return null;
  const at = history[file]?.madeAt;
  const from = !at ? 'your last file' : `your file from ${new Date(at).toDateString() === now.toDateString() ? `${clock(at, now)} today` : day(at, now)}`;
  return `Only this computer has what changed since ${from}`;
}

/** What a save was, as a title in the history. */
export function entryTitle({ kind, changes: changed, answers }: SaveEntry): string {
  switch (kind) {
    case 'by_hand': return 'Saved this computer';
    case 'update': return changed.length > 0 ? `Updated ${formatCount(changed.length, 'app')}` : 'Updated apps';
    case 'answer': return changed.length > 0 ? `Saved ${changes(changed.length)}` : answers.length > 0 ? `Kept ${changes(answers.length)}` : 'Kept your changes';
    default: return changed.length > 0 ? `Saved ${changes(changed.length)}` : 'Saved';
  }
}

/** The line below the title: when, who and how much, and what became of the save. */
export function entryNote(save: SaveEntry, now: Date): string {
  const parts = [when(save.madeAt, now)];
  if (save.kind === 'by_hand' && save.apps !== undefined) parts.push(formatCount(save.apps, 'app'));
  if (save.kind === 'automatic') parts.push('by itself');
  if (save.undoneAt) parts.push('undone');
  return parts.join(', ');
}

/** A move without versions is the same version from another source, for example from Winget and not from a file. */
function versionStep(from: string | undefined, to: string | undefined): string {
  if (from && to) return `${versionInText(from)} to ${versionInText(to)}`;
  return from || to ? 'Another version' : 'From another source';
}

/** What a save did with an app. `accepted`: the change was in the save already. */
export function changeNote(row: SaveChange, accepted = false): string {
  const { change, from, to } = row;
  const versions = from && to ? versionStep(from, to) : to ? versionInText(to) : '';
  if (accepted) return ['Kept', versions].filter(Boolean).join(', ');
  switch (change) {
    case 'new': return ['Added to your save', versions].filter(Boolean).join(', ');
    case 'gone': return 'Taken out of your save';
    case 'moved': return versionStep(from, to);
    case 'left_out': return 'Left out of your save';
    case 'may_be_left_out': return `Waits, because it can be ${leftOutProgram(row)}`;
    case 'held': return 'Stays on its version';
    case 'not_held': return 'Does not stay on its version any more';
    default: return 'Changed';
  }
}

export interface ChangeGroup {
  title: string;
  items: Array<{ key: string; name: string; note?: string }>;
}

/** What going back to a save would change in the save. */
export function goingBack({ changes: changed, settings }: UndoAnswer): ChangeGroup[] {
  const apps = (title: string, test: (change: SaveChange) => boolean, note: (change: SaveChange) => string | undefined): ChangeGroup =>
    ({ title, items: changed.filter(test).map((change) => ({ key: change.key, name: change.name, note: note(change) })) });
  return [
    apps('Leave your save', ({ change }) => change === 'gone', () => undefined),
    apps('Leave your save, as you left them out then', ({ change }) => change === 'left_out', () => undefined),
    apps('Wait, because each can be a program that you left out', ({ change }) => change === 'may_be_left_out', (row) => row.mayBe && `Can be ${leftOutProgram(row)}`),
    apps('Come back into your save', ({ change }) => change === 'new', ({ to }) => to && versionInText(to)),
    apps('Become another version', ({ change, from, to }) => change === 'moved' && !!(from || to), ({ from, to }) => versionStep(from, to)),
    apps('Come from another source', ({ change, from, to }) => change === 'moved' && !from && !to, () => undefined),
    apps('Stay on their version', ({ change }) => change === 'held', ({ to, from }) => (to || from) && versionInText((to || from)!)),
    apps('Do not stay on their version any more', ({ change }) => change === 'not_held', () => undefined),
    apps('Change', ({ change }) => !['gone', 'left_out', 'may_be_left_out', 'new', 'moved', 'held', 'not_held'].includes(change), () => undefined),
    { title: 'Settings become the ones of that save', items: settings.map((name, i) => ({ key: `${name}#${i}`, name })) },
  ].filter((group) => group.items.length > 0);
}
