/**
 * The answers of `scan` and `updates`, checked against the engine's contract.
 *
 * An answer without its lists is refused: a renamed field would otherwise read as "no apps" or "no
 * updates". One odd row costs only what it does not say. Its app stays on the screen, and counts as not
 * checked. Words that the contract may add (a status, a reason, a source, a group) are accepted.
 *
 * Names, makers and versions are text of other programs, so they come out on one line and short.
 */

import { descriptionOf, lookOf } from './app-look';
import { isPart } from './app-part';
import type { Program } from './seen-programs';
import { appKey, AnswerShapeError, fields, isCount, isFields, isTime, nameOf, rows, shown, time, word, type Fields } from './answer-shape';
import { shortName } from './setup-text';
import type { UpdatesEvent } from './streaming-events';

const CHANGES = ['gone', 'new', 'moved', 'same', 'left_out', 'not_checked'] as const;
export type AppChange = (typeof CHANGES)[number];

export interface SavedApp {
  version?: string;
  /** The person asked for this version in the save. */
  held?: boolean;
  /** Where a setup would install the app from, when that is another place. */
  source?: string;
}

export interface ScannedApp {
  /** Empty when the engine names none. */
  source: string;
  ref: string;
  name: string;
  maker?: string;
  description?: string;
  fromPackage?: boolean;
  version?: string;
  icon?: string;
  /** Whether the app is on this computer. Absent when the engine cannot say. */
  installed?: boolean;
  /** No package manager knows the app, so the person updates it by hand. */
  manual: boolean;
  /** A package manager that Endstate works with. */
  neededByEndstate?: boolean;
  /** No app of a person, see `app-part`. */
  part?: boolean;
  change?: AppChange;
  direction?: 'newer' | 'older';
  reason?: string;
  saved?: SavedApp;
  /** Whether the newest save that the engine keeps has this change. Absent when that is not certain, which is not "no". */
  inNewestSave?: boolean;
}

export interface SourceAnswer {
  source: string;
  status: string;
  reason?: string;
  /** Only these parts of the source gave no answer. */
  remotes?: string[];
}

export interface ScanChanges {
  /** Absent when the save does not say when it was made. */
  savedAt?: string;
  /** Absent when the save names no computer, such as one from an older version. */
  sameComputer?: boolean;
}

/** An app whose new version works after a restart of the computer. */
export interface DueRestart {
  source: string;
  ref: string;
  name: string;
  /** Nobody can say when the computer started, so the restart can be over. */
  unsure: boolean;
}

/** An update that was cut off, for example because the computer switched off. */
export interface CutOff {
  source: string;
  ref: string;
  name: string;
  /** When the update started. */
  since: string;
}

export interface ScanAnswer {
  apps: ScannedApp[];
  /** What Windows named during the look and the answer does not have. No number counts these. */
  programs?: Program[];
  /** Absent when the scan had no save to compare with. */
  changes?: ScanChanges;
  sources: SourceAnswer[];
  /** Absent when the engine could not count them. That is not 0. */
  systemPackages?: number;
  /** Absent when the engine does not know it. That is not "none". */
  restartDue?: DueRestart[];
  interrupted?: CutOff;
}

export interface OfferedUpdate {
  source: string;
  ref: string;
  name: string;
  /** The installed version, when the package manager knows it. */
  version?: string;
  available?: string;
  held?: boolean;
  /** Endstate works with this app, so nobody is offered the update. */
  neededByEndstate?: boolean;
  /** Why nobody can start this update. Absent for one that can start. */
  reason?: string;
  /** The row as the engine sent it. `install-updates` takes it back like this. */
  sent: Record<string, unknown>;
}

export interface UncheckedApp {
  source: string;
  ref: string;
  name: string;
  version?: string;
  reason: string;
}

export interface UpdatesAnswer {
  checkedAt: string;
  updates: OfferedUpdate[];
  notChecked: UncheckedApp[];
  sources: SourceAnswer[];
  /** A row had no name, or the engine counted another number of updates than it listed. */
  odd: boolean;
}

/** What the package managers have said while others still look. */
export interface UpdatesSoFar {
  answer: UpdatesAnswer;
  /** The ones that still look. Absent when the engine does not name them. */
  remaining?: string[];
}

export function parseSources(value: unknown): SourceAnswer[] {
  return rows(value, 'sources').map((row) => ({
    source: word(row, 'source') ?? '',
    status: word(row, 'status') ?? '',
    reason: word(row, 'reason'),
    ...(Array.isArray(row.remotes) && { remotes: row.remotes.map((name) => shortName(typeof name === 'string' ? name : '')).filter(Boolean) }),
  }));
}

function parseSaved(value: unknown): SavedApp | undefined {
  if (!isFields(value)) return undefined;
  return { version: shown(value, 'version'), held: value.held === true || undefined, source: word(value, 'source') };
}

/** Icons are data of other programs. Only a PNG data address reaches an image on the screen. */
function pngOnly(value: unknown): string | undefined {
  return typeof value === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : undefined;
}

function parseCutOff(value: unknown): CutOff | undefined {
  if (value === undefined) return undefined;
  const row = fields(value, 'interrupted');
  const ref = word(row, 'ref');
  return ref ? { source: word(row, 'source') ?? '', ref, name: nameOf(row), since: word(row, 'since') ?? '' } : undefined;
}

export function parseScan(data: unknown): ScanAnswer {
  const answer = fields(data, 'data');
  const changes = answer.changes === undefined ? undefined : fields(answer.changes, 'changes');
  return {
    apps: rows(answer.apps, 'apps').map((row): ScannedApp => {
      const change = CHANGES.find((known) => known === row.change) ?? 'not_checked';
      return {
        source: word(row, 'source') ?? '',
        ref: word(row, 'ref') ?? '',
        name: nameOf(row),
        maker: shown(row, 'maker'),
        ...descriptionOf(lookOf(row)),
        version: shown(row, 'version'),
        icon: pngOnly(row.icon),
        installed: typeof row.installed === 'boolean' ? row.installed : undefined,
        // `by_hand`: the save describes how a person installs the app, and no package manager has it.
        manual: row.group === 'manual' || row.source === 'by_hand',
        neededByEndstate: row.neededByEndstate === true || undefined,
        part: isPart(row.kind, nameOf(row), word(row, 'ref')) || undefined,
        change: changes && change,
        direction: row.direction === 'newer' || row.direction === 'older' ? row.direction : undefined,
        reason: word(row, 'reason'),
        saved: parseSaved(row.saved),
        inNewestSave: typeof row.inNewestSave === 'boolean' ? row.inNewestSave : undefined,
      };
    }),
    changes: changes && { savedAt: time(changes, 'savedAt'), sameComputer: typeof changes.sameComputer === 'boolean' ? changes.sameComputer : undefined },
    sources: parseSources(answer.sources),
    systemPackages: isCount(answer.systemPackages) ? answer.systemPackages : undefined,
    restartDue: answer.restartDue === undefined ? undefined : rows(answer.restartDue, 'restartDue').flatMap((row): DueRestart[] => {
      const ref = word(row, 'ref');
      return ref ? [{ source: word(row, 'source') ?? '', ref, name: nameOf(row), unsure: word(row, 'reason') === 'start_time_unknown' }] : [];
    }),
    interrupted: parseCutOff(answer.interrupted),
  };
}

export function parseUpdates(data: unknown): UpdatesAnswer {
  const answer = fields(data, 'data');
  if (!isTime(answer.checkedAt)) throw new AnswerShapeError('data.checkedAt');

  const seen = new Set<string>();
  let odd = false;
  // A row that names no app cannot be told to anybody. An app that comes twice is one app.
  const named = (row: Fields) => {
    const app = { source: word(row, 'source') ?? '', ref: word(row, 'ref') ?? '' };
    if (!app.ref) odd = true;
    else if (seen.has(appKey(app))) return null;
    seen.add(appKey(app));
    return app.ref ? { ...app, name: nameOf(row), version: shown(row, 'version') } : null;
  };
  const updates = rows(answer.updates, 'updates').flatMap((row): OfferedUpdate[] => {
    const app = named(row);
    return app ? [{ ...app, available: shown(row, 'available'), held: row.held === true || undefined, neededByEndstate: row.neededByEndstate === true || undefined, reason: word(row, 'reason'), sent: row }] : [];
  });
  const notChecked = rows(answer.notChecked, 'notChecked').flatMap((row): UncheckedApp[] => {
    const app = named(row);
    return app ? [{ ...app, reason: word(row, 'reason') ?? '' }] : [];
  });
  const counted = ((answer.updates ?? []) as unknown[]).filter((row) => !isFields(row) || (row.held !== true && row.neededByEndstate !== true && word(row, 'reason') === undefined));
  if (answer.count !== counted.length) odd = true;

  return { checkedAt: answer.checkedAt, updates, notChecked, sources: parseSources(answer.sources), odd };
}

/** An event with a row that this app cannot read says nothing. The answer at the end says it all. */
export function joinUpdates(before: UpdatesSoFar | undefined, { timestamp, sources, updates = [], notChecked = [], remaining }: UpdatesEvent): UpdatesSoFar | undefined {
  try {
    const more = parseUpdates({ checkedAt: timestamp, sources, updates, notChecked });
    const known = new Set([...before?.answer.updates ?? [], ...before?.answer.notChecked ?? []].map(appKey));
    const isNew = (app: { source: string; ref: string }) => !known.has(appKey(app));
    return {
      answer: {
        ...more, odd: true,
        updates: [...before?.answer.updates ?? [], ...more.updates.filter(isNew)],
        notChecked: [...before?.answer.notChecked ?? [], ...more.notChecked.filter(isNew)],
        sources: [...before?.answer.sources ?? [], ...more.sources],
      },
      ...(Array.isArray(remaining) ? { remaining: remaining.filter((source): source is string => typeof source === 'string') } : {}),
    };
  } catch {
    return before;
  }
}
