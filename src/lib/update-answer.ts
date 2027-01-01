/**
 * The answer of `install-updates`. A row says what the engine saw on the computer.
 *
 * A status that this app does not know, or none, is "not updated". Only the list of apps is required,
 * and in a preview also the questions of the system: nobody may start a run without knowing them.
 */

import { AnswerShapeError, appKey, fields, isFields, nameOf, rows, rowsIfAny, shown, word } from './answer-shape';
import { inBrief, oneLine } from './setup-text';

export interface RunApp {
  key: string;
  source: string;
  ref: string;
  name: string;
  version?: string;
  available?: string;
  /** The run takes the newest version of the source, which can be newer than `available`. */
  newest: boolean;
  /** What the engine saw after the run. */
  installedVersion?: string;
  status: string;
  reason?: string;
  /** The sentence of the engine about the moment when it wrote it. */
  message?: string;
  /** Whether the system asks before it updates the app: `needed`, `not_needed` or `unknown`. */
  permission?: string;
  /** Whether the app was open. Absent when the engine cannot tell. */
  open?: boolean;
  rebootRequired: boolean;
  /** The engine does not call the app updated, and a new version was there all the same. Also with `present`. */
  newVersionPresent?: boolean;
  /** The update had begun to change the app and did not end well, so the app can be missing or not open. */
  checkApp?: boolean;
  canRetry: boolean;
  /** Whether the save has the app with `installedVersion`. Absent when nobody knows it. */
  inSave?: boolean;
  /** No answer has the app. The status is the one of its last event, which names no version. */
  onlyEvent?: boolean;
  /** The version that a repeat of the run saved, when the save of this run could not take one in. */
  savedLater?: string;
  /** What became of the save of the run that has this result. */
  save?: RunSave;
}

export interface RunSave {
  /** A word of the engine. */
  status?: string;
  /** Why the save failed. */
  reason?: string;
}

/** Another app that has a new version in the save since this run. */
export interface AlsoChanged {
  key: string;
  source: string;
  ref: string;
  name: string;
  from?: string;
  to?: string;
}

/** The words for the end of an app in a run. A later engine can have more of them. */
export const knowsEnd = (status: string): boolean => ['updated', 'present', 'skipped', 'failed', 'not_started'].includes(status);

/** What became of an app. `unknown`: nobody can say whether its update worked. */
export type Outcome = 'restart' | 'updated' | 'present' | 'unknown' | 'not_started' | 'refused' | 'failed';

/** Each outcome follows from the words of the engine alone. The texts of the versions are only for the screen. */
export function outcomeOf({ status, reason, rebootRequired, newVersionPresent, checkApp }: Pick<RunApp, 'status' | 'reason'> & Partial<Pick<RunApp, 'rebootRequired' | 'newVersionPresent' | 'checkApp'>>): Outcome {
  if (status === 'updated') return rebootRequired ? 'restart' : 'updated';
  if (status === 'present') return 'present';
  if (newVersionPresent) return 'unknown';
  switch (status) {
    case 'not_started': return 'not_started';
    case 'skipped': case 'failed': return reason === 'cancelled_by_user' && !checkApp ? 'refused' : 'failed'; // a late no is not harmless
    // No answer, or a word that this app does not know.
    default: return 'unknown';
  }
}

/** Whether a press can repeat the app. Before a restart nothing helps, and the restart ends this app too. What the person updates by hand ends the same way each time. */
export const mayRepeat = ({ canRetry, reason }: RunApp): boolean => canRetry && reason !== 'reboot_required' && reason !== 'update_by_hand';

/** One window of the system that asks for permission. */
export interface Ask {
  /** `false`: the window can also stay away. */
  certain: boolean;
  apps: string[];
}

export interface RunAnswer {
  /** In the order of the run. */
  apps: RunApp[];
  /** The windows that the engine expects. Only a preview has them. */
  asks: Ask[];
  /** The other apps whose new version went into the save. */
  alsoChanged: AlsoChanged[];
  /** Absent when the engine did not say it. */
  save?: RunSave;
}

const readApp = (row: Record<string, unknown>) => ({ source: word(row, 'source') ?? '', ref: word(row, 'ref') ?? '' });

/** Whether a preview saw another computer than the look before it. The numbers of that look are then wrong. */
export const isNews = ({ apps }: Pick<RunAnswer, 'apps'>): boolean =>
  apps.some(({ status, reason }) => status === 'present' || ['version_changed', 'not_installed', 'not_offered', 'reboot_required'].includes(reason ?? ''));

/** `dryRun` is what the app asked for. An answer about the other kind of run is refused. */
export function parseInstallUpdates(data: unknown, dryRun: boolean): RunAnswer {
  const answer = fields(data, 'data');
  if (answer.dryRun !== dryRun) throw new AnswerShapeError('data.dryRun');
  const asks = dryRun ? rows(fields(answer.permission, 'permission').asks, 'permission.asks') : [];
  const save = isFields(answer.save) ? { status: word(answer.save, 'status'), reason: word(answer.save, 'reason') } : undefined;

  return {
    // The row has both versions, so its name needs none.
    apps: inBrief(rows(answer.apps, 'apps').map((row): RunApp => {
      const app = readApp(row);
      return {
        key: appKey(app), ...app,
        name: nameOf(row),
        version: shown(row, 'version'),
        available: shown(row, 'available'),
        newest: row.newest === true,
        installedVersion: shown(row, 'installedVersion'),
        status: word(row, 'status') ?? '',
        reason: word(row, 'reason'),
        message: oneLine(word(row, 'message') ?? '') || undefined,
        permission: word(row, 'permission'),
        open: typeof row.open === 'boolean' ? row.open : undefined,
        rebootRequired: row.rebootRequired === true,
        newVersionPresent: row.newVersionPresent === true,
        checkApp: row.checkApp === true || undefined,
        canRetry: row.canRetry === true,
        inSave: typeof row.inSave === 'boolean' ? row.inSave : undefined,
        save,
      };
    })),
    asks: asks.map((ask) => ({ certain: ask.certain === true, apps: rowsIfAny(ask.apps).map((app) => appKey(readApp(app))) })),
    alsoChanged: inBrief(rowsIfAny(answer.alsoChanged).map((row) => {
      const app = readApp(row);
      return { key: appKey(app), ...app, name: nameOf(row), from: shown(row, 'from'), to: shown(row, 'to') };
    })),
    save,
  };
}
