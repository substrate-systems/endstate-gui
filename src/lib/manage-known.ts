/**
 * What is known about this computer after a look: the one place that decides what the screen "Manage this
 * computer" may say.
 *
 * It takes the two answers of the engine, the save and the times, and joins them into one row for each
 * app. It compares no versions: a change, an update and "not checked" come from the engine. The words are
 * in `manage-model`, and they rest on the facts of this file alone.
 */

import { appKey } from './answer-shape';
import type { LongInstaller, Problem, Wait } from './ask-engine';
import type { CutOff, ScanAnswer, ScannedApp, SourceAnswer, UpdatesAnswer, UpdatesSoFar } from './manage-answer';
import { sourceName, wordFor } from './manage-names';
import type { RefreshAnswer, SavesList } from './saves-answer';
import { isProgramOf } from './seen-programs';

/** How the look for updates stands. */
export type LookForUpdates =
  /** `soFar`: what some package managers said while others still look. */
  | { phase: 'looking'; waiting?: Wait; soFar?: UpdatesSoFar }
  | { phase: 'answered'; answer: UpdatesAnswer }
  | { phase: 'failed'; message: string; installer?: LongInstaller }
  | { phase: 'unsupported' };

/** What is known about the updates of one app. */
export type AppUpdate =
  /** `needed`: Endstate works with this app and does not update it here. */
  | { kind: 'available' | 'held' | 'needed'; available?: string; offered: boolean }
  /**
   * The app waits for a restart of the computer, and nobody can update it before. `available`: its source offers
   * this version. It can be the one that waits or a newer one, and nobody can tell which.
   */
  | { kind: 'restart'; available?: string }
  /** There is an update, and nobody can start it. `reason` is the word of the engine. */
  | { kind: 'cannot_start'; reason: string }
  /** `why` finishes the sentence "Not checked: …". Absent when nobody said why. */
  | { kind: 'not_checked'; why?: string }
  /** `only_seen`: Windows names the program, and the engine says nothing about it. */
  | { kind: 'looking' | 'none' | 'by_hand' | 'with_endstate' | 'gone' | 'only_seen' };

export interface AppRow extends ScannedApp {
  /** Its own for each row. An app can have several rows, and `appKey` is the same for all of them. */
  key: string;
  update: AppUpdate;
  /** An update of the app needs a restart of the computer. `maybe`: the restart can be over. */
  restart?: 'due' | 'maybe';
  /** The last save of this computer has settings of the app. Absent when it has none, and when nobody knows. */
  settingsSaved?: true;
}

export type SaveState =
  | 'none' | 'compared'
  /** The engine could not read it. */
  | 'unreadable'
  /** From an Endstate that did not write which computer it saved. */
  | 'older'
  | 'other_computer'
  /** The engine lost the mark of this computer, so nobody knows whose save it is. */
  | 'computer_unknown'
  /** The engine compared nothing and did not say why. */
  | 'not_comparable';

/** What the engine said about the saves that it keeps. */
export interface KeptSaves {
  list?: SavesList;
  /** Why there is no list. */
  problem?: Problem;
  /** The automatic save of this look. */
  refresh?: RefreshAnswer;
  /** Why that save did not work. */
  notSaved?: Problem;
}

export interface Looked {
  kept?: KeptSaves;
  scan: ScanAnswer;
  updates: LookForUpdates;
  /** The file that the scan was to compare with, or ''. */
  save: string;
  /** Why the engine could not read that file. */
  saveError?: string;
  /** When the scan began. */
  at: string;
  linux: boolean;
  /** When the last save, set up or update of this computer began or ended, as far as the app knows. */
  changedAt: string | null;
  /** Whether the last save has settings of an app. Absent while nobody read that save. */
  hasSettings?: (app: Pick<ScannedApp, 'ref' | 'name'>) => boolean;
}

/** Numbers of apps. An app with two rows is one app. */
export interface Counts {
  all: number;
  /** The apps that the engine found on this computer. */
  here: number;
  updates: number;
  /** The apps that need a restart, or may need one. */
  restart: number;
  cannotStart: number;
  held: number;
  byHand: number;
  changed: number;
  same: number;
  /** The source answered, and it has no new version. */
  none: number;
  /** For updates or against the save, each app once. */
  unchecked: number;
}

/** What is known about the changes and the save that the engine keeps. */
export interface Keeping {
  /** The keys of the rows with a change that the newest save has already. */
  inSave: Set<string>;
  /** The rows with a change that the newest save does not have. Not an app that is gone or that stays on its version. */
  toSave: Set<string>;
  /** The rows of which the engine does not say whether the newest save has the change. No sentence says more. */
  unsure: Set<string>;
  /** Why a change waits, by the key of its row. */
  waits: Map<string, string>;
  /** New entries that nobody could name. */
  newEntries: number;
  notSaved?: Problem;
}

export interface Known {
  /** Absent when the engine keeps no save of this computer. */
  keeping?: Keeping;
  rows: AppRow[];
  /** The programs that a person saw during the look and that the answer does not have. They count as apps on this computer, and in no other number. */
  programs: AppRow[];
  counts: Counts;
  /** Nobody can say whether the restarts are over. */
  restartsUnsure: boolean;
  /** An update that was cut off. */
  cutOff?: CutOff;
  save: SaveState;
  saveError?: string;
  savedAt?: string;
  updates: 'looking' | 'answered' | 'failed' | 'unsupported';
  /** What the look for updates waits for. */
  waiting?: Wait;
  /** The package managers that still look, when others have answered. */
  stillLooks?: string[];
  updatesError?: string;
  /** An installer runs for so long that the engine looks for nothing. */
  installer?: LongInstaller;
  /**
   * Every source of both answers was read, no app is without an answer, both looks are newer than the save and
   * the last change of the computer, no restart is due, and no program stands there that the answer does not have. Only then may a sentence speak of everything.
   */
  complete: boolean;
  everythingUpToDate: boolean;
  /** Each app is up to date, stays on its version by the wish of the person, or is not updated here. */
  nothingToUpdate: boolean;
  nothingChanged: boolean;
  /** The save is of this computer, and still not one app could be compared with it. */
  nothingCompared: boolean;
  /** The older of the two looks, or null while there is only one. */
  checkedAt: string | null;
  /** The sources without an answer, and the ones that the engine leaves out by its own rule. */
  unread: SourceAnswer[];
  unasked: SourceAnswer[];
  /** Endstate asked for updates, and not one source gave an answer. */
  nobodyAnswered: boolean;
  notScanned: string[];
  notLookedAt: string[];
  /** Packages of the distribution that nobody checked. `unknown`: the engine did not count them. */
  systemPackages: number | 'unknown';
}

const FAILED: Record<string, string> = {
  timed_out: 'did not answer in two minutes',
  stopped: 'was stopped by another run of Endstate',
  unreachable: 'could not reach its server',
  unreadable: 'gave an answer that Endstate cannot read',
  needs_administrator: 'asks for administrator rights',
  needs_answer: 'asks you to accept something first',
  command_failed: 'reported a problem',
  installer_running: 'waits for an installer that still runs',
};

/** Why a source gave no answer, as the end of a sentence about it. */
export const whyFailed = (reason: string | undefined) => wordFor(FAILED, reason);

const NO_ANSWER: Record<string, string> = {
  list_not_refreshed: 'its list in Homebrew can be old',
  no_version: 'the installed version is not known',
  updates_itself: 'the app updates itself',
};

const READ = ['succeeded', 'not_available'];

/** What the package managers have said of updates, all of them or some. */
export const saidOf = (look: LookForUpdates): UpdatesAnswer | undefined =>
  (look.phase === 'answered' ? look.answer : look.phase === 'looking' ? look.soFar?.answer : undefined);

/** What the engine said about an app itself comes first, then what it said about the source of the app. */
function updateOf(app: ScannedApp, look: LookForUpdates, waits: boolean): AppUpdate {
  const same = (row: { source: string; ref: string }) => row.source === app.source && row.ref === app.ref;
  const answer = saidOf(look);
  const offered = answer?.updates.find(same);
  const unchecked = answer?.notChecked.find(same);
  const needed = app.neededByEndstate || offered?.neededByEndstate;
  // The package manager can show the new version already, offer the same update again, or give no answer.
  if (waits) return { kind: 'restart', available: offered && !offered.held && !offered.reason && !needed ? offered.available : undefined };
  if (app.change === 'gone') return { kind: 'gone' };
  if (app.manual) return { kind: 'by_hand' };
  if (!answer) return { kind: look.phase === 'looking' ? 'looking' : 'not_checked' };

  if (offered) {
    const { available, held, reason } = offered;
    if (needed || held) return { kind: needed ? 'needed' : 'held', available, offered: true };
    return reason ? { kind: 'cannot_start', reason } : { kind: 'available', available, offered: true };
  }
  if (unchecked) {
    if (unchecked.reason === 'not_offered') return { kind: 'not_checked', why: `${sourceName(app.source)} does not have this app in its list` };
    if (unchecked.reason === 'remote_failed') return { kind: 'not_checked', why: `a part of ${sourceName(app.source)} gave no answer` };
    return { kind: 'not_checked', why: wordFor(NO_ANSWER, unchecked.reason) };
  }
  if (!app.installed) return { kind: 'not_checked', why: 'Endstate cannot tell whether the app is on this computer' };

  const source = answer.sources.find((answer) => answer.source === app.source);
  if (!source && look.phase === 'looking') return { kind: 'looking' };
  switch (source?.status) {
    case 'succeeded': return needed ? { kind: 'needed', offered: false } : { kind: 'none' };
    case 'with_endstate': return { kind: 'with_endstate' };
    case 'failed': {
      // The engine does not say which apps belong to the part without an answer.
      if (source.remotes?.length) return { kind: 'not_checked', why: `a part of ${sourceName(app.source)} gave no answer` };
      return { kind: 'not_checked', why: `${sourceName(app.source)} ${whyFailed(source.reason) ?? 'gave no answer'}` };
    }
    case 'not_checked': return { kind: 'not_checked', why: `Endstate does not look at ${sourceName(app.source)}` };
    case undefined: return { kind: 'not_checked', why: 'no package manager knows this app' };
    default: return { kind: 'not_checked' };
  }
}

export const hasChanged = (row: AppRow) => row.change === 'gone' || row.change === 'new' || row.change === 'moved';

/** Nobody looked for updates of the app, or nobody compared it with the save. */
export const isUnchecked = (row: AppRow) => row.update.kind === 'not_checked' || row.change === 'not_checked';

export type Group = 'updates' | 'restart' | 'cannot_start' | 'changed' | 'apps' | 'by_hand' | 'parts' | 'only_seen';

/** The one group of the list that has the app. */
export function groupOf(row: AppRow): Group {
  if (row.update.kind === 'only_seen') return 'only_seen';
  if (row.manual) return row.part ? 'parts' : 'by_hand';
  if (row.update.kind === 'available') return 'updates';
  if (row.update.kind === 'restart' || row.update.kind === 'cannot_start') return row.update.kind;
  if (row.part) return 'parts';
  return hasChanged(row) ? 'changed' : 'apps';
}

const PLACE: Record<Group, number> = { updates: 0, restart: 1, cannot_start: 2, changed: 3, apps: 4, by_hand: 5, parts: 6, only_seen: 7 };
const byName = (a: AppRow, b: AppRow) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true });

/** One row for each app, in the order of the screen: updates, what keeps an update waiting, changes, the rest, the apps by hand, and last the parts of the system. */
function rowsOf({ scan, updates, hasSettings }: Looked): AppRow[] {
  const apps = [...scan.apps];
  const said = saidOf(updates);
  if (said) {
    const here = new Set(apps.filter((app) => app.change !== 'gone').map(appKey));
    // An app that came after the scan, or one that the scan called gone. The package manager has it, and its
    // look is the later one, so the app is on this computer.
    for (const { source, ref, name, version } of [...said.updates, ...said.notChecked]) {
      const key = appKey({ source, ref });
      if (here.has(key)) continue;
      here.add(key);
      const gone = apps.findIndex((app) => appKey(app) === key);
      const app: ScannedApp = {
        ...apps[gone], source, ref, name, version, installed: true, manual: false,
        icon: apps[gone]?.icon ?? scan.programs?.find((program) => isProgramOf({ source, ref, name, version, manual: false }, program))?.icon,
        change: scan.changes && 'not_checked', reason: scan.changes && 'found_later',
      };
      if (gone < 0) apps.push(app);
      else apps[gone] = app;
    }
  }
  // Between the update and the restart, an app can be missing from both looks.
  const listed = new Set(apps.map(appKey));
  const restarts = new Map(scan.restartDue?.map((due) => [appKey(due), due]));
  for (const [key, { source, ref, name }] of restarts) {
    if (!listed.has(key)) apps.push({ source, ref, name, manual: false, change: scan.changes && 'not_checked' });
  }
  const used = new Map<string, number>();
  const rows = apps.map((app): AppRow => {
    const key = appKey(app);
    const times = used.get(key) ?? 0;
    used.set(key, times + 1);
    const due = restarts.get(key);
    const restart = due && (due.unsure ? 'maybe' : 'due');
    return { ...app, key: times ? `${key}#${times}` : key, update: updateOf(app, updates, restart === 'due'), restart, ...(scan.changes?.sameComputer && hasSettings?.(app) && { settingsSaved: true as const }) };
  });
  return rows.sort((a, b) => PLACE[groupOf(a)] - PLACE[groupOf(b)] || byName(a, b));
}

/** Without those that the look for updates has found since. */
const programsOf = ({ apps, programs = [] }: ScanAnswer, rows: AppRow[]): AppRow[] => {
  const listed = new Set(apps.map(appKey));
  const later = rows.filter((row) => !listed.has(appKey(row)));
  return programs.filter((program) => !later.some((row) => isProgramOf(row, program)))
    .map((program): AppRow => ({ ...program, key: `program:${program.name}`, source: '', ref: program.name, installed: true, manual: false, update: { kind: 'only_seen' } }))
    .sort(byName);
};

/** How many apps these rows are. */
export const appsIn = (rows: AppRow[]): number => new Set(rows.map(appKey)).size;

function countsOf(rows: AppRow[], programs: AppRow[]): Counts {
  const count = (test: (row: AppRow) => boolean) => appsIn(rows.filter(test));
  return {
    // A person counts what the screen shows.
    all: appsIn(rows) + programs.length,
    here: count((row) => row.installed === true) + programs.length,
    updates: count((row) => row.update.kind === 'available'),
    restart: count((row) => row.restart !== undefined),
    cannotStart: count((row) => row.update.kind === 'cannot_start'),
    held: count((row) => row.update.kind === 'held'),
    byHand: count((row) => row.manual),
    changed: count(hasChanged),
    same: count((row) => row.change === 'same'),
    none: count((row) => row.update.kind === 'none'),
    unchecked: count(isUnchecked),
  };
}

function saveStateOf({ scan, save, saveError, kept }: Looked): SaveState {
  if (saveError !== undefined) return 'unreadable';
  if (!scan.changes) return save ? 'not_comparable' : 'none';
  if (scan.changes.sameComputer) return 'compared';
  if (kept?.refresh?.status === 'computer_unknown') return 'computer_unknown';
  if (scan.changes.sameComputer === undefined || scan.apps.some((app) => app.reason === 'older_save')) return 'older';
  return scan.apps.some((app) => app.reason === 'other_computer') ? 'other_computer' : 'not_comparable';
}

function keepingOf(rows: AppRow[], kept: KeptSaves | undefined): Keeping | undefined {
  if (!kept?.list?.newest) return undefined;
  const waiting = kept.refresh?.notSaved ?? [];
  const reasons = new Map(waiting.map((change) => [change.key, change.reason]));
  const changed = rows.filter((row) => row.change === 'new' || row.change === 'moved');
  // The automatic save of this look came after the engine compared the apps, and its answer names what it took in.
  const taken = kept.refresh?.save?.changes ?? [];
  const inSave = new Set(changed.filter((row) => row.inNewestSave === true || taken.some((change) => change.key === appKey(row) && change.to === row.version)).map((row) => row.key));
  const waits = new Map(changed.filter((row) => !inSave.has(row.key)).flatMap((row): Array<[string, string]> => {
    const reason = reasons.get(appKey(row));
    return reason ? [[row.key, reason]] : [];
  }));
  const others = changed.filter((row) => !inSave.has(row.key) && waits.get(row.key) !== 'held');
  const isMissing = (row: AppRow) => row.inNewestSave === false || waits.has(row.key);
  return {
    inSave, waits,
    toSave: new Set(others.filter(isMissing).map((row) => row.key)),
    unsure: new Set(others.filter((row) => !isMissing(row)).map((row) => row.key)),
    newEntries: waiting.filter((change) => change.reason === 'needs_full_look').length,
    notSaved: kept.notSaved,
  };
}

/** The engine cuts some of its times to whole seconds. */
const second = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** Whether both looks came after the save and after everything that the app did to the computer. */
function isNewest({ scan, updates, at, changedAt }: Looked): boolean {
  if (updates.phase !== 'answered') return false;
  const looks = [at, updates.answer.checkedAt].map(second);
  return [scan.changes?.savedAt, changedAt].every((change) => !change || looks.every((look) => look >= second(change)));
}

/** An engine that does not name them read these sources in the scan, and none of them has answered. */
function stillLooks({ sources }: ScanAnswer, { answer, remaining }: UpdatesSoFar): string[] {
  const answered = new Set(answer.sources.map(({ source }) => source));
  return remaining ?? sources.filter(({ source, status }) => status === 'succeeded' && !answered.has(source)).map(({ source }) => source);
}

export function whatIsKnown(looked: Looked): Known {
  const { scan, updates, saveError } = looked;
  const rows = rowsOf(looked);
  const programs = programsOf(scan, rows);
  const counts = countsOf(rows, programs);
  const save = saveStateOf(looked);
  const asked = updates.phase === 'answered' ? updates.answer.sources : [];

  // Only Linux has packages that the engine counts without a row. When it could not count them, there is no number.
  const systemPackages = scan.systemPackages ?? (looked.linux ? 'unknown' : 0);

  // A source that the engine never asks for updates is harmless when no app comes from it: an app that does
  // is "not checked", and then nothing here is complete.
  const readAll = scan.sources.length > 0 && scan.sources.every((source) => READ.includes(source.status))
    && asked.some((source) => source.status === 'succeeded')
    && asked.every((source) => [...READ, 'with_endstate', 'not_checked'].includes(source.status));
  const complete = readAll && isNewest(looked) && !(updates.phase === 'answered' && updates.answer.odd)
    && counts.unchecked === 0 && counts.restart === 0 && systemPackages === 0 && programs.length === 0;

  const every = (test: (update: AppUpdate) => boolean) => complete && rows.length > 0 && rows.every((row) => test(row.update));
  // An app that Endstate needs is up to date like any other, when its source answered and has no update.
  const upToDate = (update: AppUpdate) => update.kind === 'none' || update.kind === 'gone' || (update.kind === 'needed' && !update.offered);
  return {
    rows, programs, counts, save, saveError,
    restartsUnsure: rows.some((row) => row.restart === 'maybe'),
    cutOff: scan.interrupted,
    keeping: save === 'compared' ? keepingOf(rows, looked.kept) : undefined,
    savedAt: scan.changes?.savedAt,
    updates: updates.phase,
    waiting: updates.phase === 'looking' ? updates.waiting : undefined,
    stillLooks: updates.phase === 'looking' && updates.soFar ? stillLooks(scan, updates.soFar) : undefined,
    updatesError: updates.phase === 'failed' ? updates.message : undefined,
    installer: updates.phase === 'failed' ? updates.installer : undefined,
    complete,
    everythingUpToDate: every(upToDate),
    nothingToUpdate: every((update) => upToDate(update) || update.kind === 'held' || update.kind === 'needed'),
    nothingChanged: complete && save === 'compared' && rows.length > 0 && counts.changed === 0,
    nothingCompared: save === 'compared' && rows.length > 0 && rows.every((row) => row.change === 'not_checked'),
    checkedAt: updates.phase === 'answered' ? [looked.at, updates.answer.checkedAt].sort((a, b) => Date.parse(a) - Date.parse(b))[0] : null,
    unread: scan.sources.filter((source) => source.status === 'failed'),
    unasked: asked.filter((source) => source.status === 'failed'),
    // Of a source with a list of parts, the other parts answered.
    nobodyAnswered: asked.some((source) => source.status === 'failed') && !asked.some((source) => source.status === 'succeeded' || source.remotes?.length),
    notScanned: scan.sources.filter((source) => source.status === 'not_checked').map((source) => source.source),
    notLookedAt: asked.filter((source) => source.status === 'not_checked' && rows.some((row) => row.source === source.source)).map((source) => source.source),
    systemPackages,
  };
}
