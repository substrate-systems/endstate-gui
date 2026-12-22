/**
 * What can be undone now, of which setup, and what the engine says stands in the way. The profile
 * list and a setup's own "Undo settings" both show this one answer.
 *
 * `revert` names the restore that it undoes. `rollback` names no run in its answer and undoes only
 * the newest outstanding one, so the run is found by asking for each recorded run by its id.
 */
import type { EndstateEnvelope, EndstateGenerationsData, EndstateRevertData } from '../types';
import type { EngineExecResult } from './engine-exec';
import { formatRelativeTime } from './lifecycle-state';
import {
  asked, ownRefusal, previewRunFiles, recordsRefusal, revertTarget, rollbackFoundNoRun, rollbackHasChanges,
  type RevertResult, type RollbackResult,
} from './run-undo';
import {
  engineRefusal, needsRecovery, onlyPendingUndo, pendingItemsOf, refusalText, undoRefusal, waitingRefusal, type FailedAnswer, type UndoRefusal,
} from './undo-refusal';

export type GenerationsResult = EngineExecResult<EndstateEnvelope<EndstateGenerationsData>>;

/** A setup that this app ran and saved. Without a run id, no engine record can be tied to it. */
export interface SavedSetup {
  runId?: string;
  profileName?: string;
  timestamp: string;
}

/** The calls that a look needs. A host without run undo has no `rollback` and no `generations`. */
export interface UndoSources {
  /** `skipPending` passes over a setup in which every setting has to wait. */
  revert: (dryRun: boolean, skipPending?: boolean) => Promise<RevertResult>;
  /** The engine can pass over such a setup. */
  canSkipPending?: boolean;
  rollback?: (runId: string, dryRun: boolean) => Promise<RollbackResult>;
  generations?: () => Promise<GenerationsResult>;
  savedSetups?: () => Promise<SavedSetup[]>;
}

/** An undo of one setup: the previews of the parts that its screen shows. */
export interface UndoOffer {
  runId: string | null;
  /** The setup as the screen names it, such as "an earlier setup (Work, 3 days ago)". */
  setup: string;
  rollback?: RollbackResult;
  revert?: RevertResult;
  /** The revert passes over a newer setup in which every setting has to wait. */
  skipPending?: boolean;
}

export interface UndoOutlook {
  /** The undo that the screen shows. */
  main: UndoOffer | null;
  /** The engine's answer that stops the settings undo, when there is no undo to show. */
  obstacle: UndoRefusal | null;
  /** What else can be undone, or is refused, of other setups. */
  others: Array<{ text: string; offer?: UndoOffer }>;
  /** Settings that a setup's own undo leaves alone, because they are not from that setup. */
  leftAlone?: string;
  /** The revert preview when nothing is left to undo: it can still name settings that the person changed. */
  empty?: EndstateRevertData;
  /** Names a setup in the words of this look, for the result of an undo. */
  nameOf: (runId: string | null) => string;
}

/** The UTC start of a run, which the engine writes into the run id. */
function runTime(runId: string): number | undefined {
  const [, y, mo, d, h, mi, s, ms = '0'] = /(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)(?:-(\d{3})\b)?/.exec(runId) ?? [];
  return y ? Date.UTC(+y, +mo - 1, +d, +h, +mi, +s, +ms) : undefined;
}

/**
 * Words for a setup. "Last" and "earlier" are said only when the known runs prove them: a setup that
 * another copy of Endstate ran can be newer than every setup saved here.
 */
function setupNames(saved: SavedSetup[], recorded: string[]) {
  const newestFirst = [...saved].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const timeOf = (runId: string) => {
    const own = saved.find((setup) => setup.runId === runId);
    return runTime(runId) ?? (own ? Date.parse(own.timestamp) : undefined);
  };
  const known = [...new Set([...saved.flatMap((setup) => setup.runId ?? []), ...recorded])];
  const isNewer = (one: string, than: string) => {
    const [a, b] = [timeOf(one), timeOf(than)];
    return a !== undefined && b !== undefined && a > b;
  };
  const nameOf = (runId: string | null): string => {
    if (!runId) return 'a setup that this app has no record of';
    const time = timeOf(runId);
    const facts = [
      saved.find((setup) => setup.runId === runId)?.profileName,
      time !== undefined && formatRelativeTime(new Date(time).toISOString()),
    ].filter(Boolean).join(', ');
    if (!facts) return 'a setup that this app has no record of';
    const which = known.some((other) => isNewer(other, runId)) ? 'an earlier setup'
      : newestFirst[0]?.runId === runId ? 'your last setup' : 'a setup';
    return `${which} (${facts})`;
  };
  return { nameOf, isNewer };
}

/** The newest setup whose apps or app preferences are not undone yet, or why nobody can say. */
async function lookAtApps({ rollback, generations }: UndoSources): Promise<{ runId?: string; rollback?: RollbackResult; failed?: UndoRefusal; recorded: string[] }> {
  if (!rollback || !generations) return { recorded: [] };
  const listed = await asked(generations);
  if (!listed.success) return { failed: engineRefusal(listed), recorded: [] };
  const records = listed.envelope.data.generations;
  const undone = new Set(records.map((record) => record.revertsRunId));
  const recorded = [...new Set(records.flatMap((record) => (record.runId && !record.rollback ? record.runId : [])))];
  for (const runId of recorded) {
    if (undone.has(runId)) continue;
    // Runs that a rollback to an older generation passed over are done too, but no record says so.
    const answer = await asked(() => rollback(runId, true));
    if (rollbackFoundNoRun(answer)) continue;
    return answer.success && !rollbackHasChanges(answer) ? { recorded } : { runId, rollback: answer, recorded };
  }
  return { recorded };
}

/** An undo beside the one on screen, in words; only what the engine can do now is offered. */
function beside(offer: UndoOffer): UndoOutlook['others'][number] {
  const { rollback, revert, setup } = offer;
  const data = rollback?.success ? rollback.envelope.data : undefined;
  const parts = [
    (data?.removedRefs?.length || data?.removedPackages?.length) && 'apps',
    data?.settings?.length && 'app preferences',
    revert && 'settings',
  ].filter(Boolean);
  if (parts.length) return { text: `The ${parts.join(', ').replace(/, (?=[^,]*$)/, ' and ')} of ${setup} can be undone.`, offer };
  return { text: `The apps of ${setup} cannot be undone yet. ${refusalText(engineRefusal(rollback as FailedAnswer))}` };
}

const NOTHING = { main: null, obstacle: null, others: [] };

/**
 * Look at what "Undo changes" can undo. Both parts of one setup are one undo, the newest setup is on
 * screen, and older ones are offered beside it. `tried` is the refusal of a live undo that could not
 * finish an interrupted restore: while the engine still asks for that, it says more than another
 * promise to finish it.
 */
export async function lookAtUndo(sources: UndoSources, tried?: UndoRefusal | null): Promise<UndoOutlook> {
  const revert = await asked(() => sources.revert(true));
  const waits = revert.success ? onlyPendingUndo(revert.envelope.data) : null;
  const earlier = waits && sources.canSkipPending ? await asked(() => sources.revert(true, true)) : null;
  const apps = await lookAtApps(sources);
  const saved = await sources.savedSetups?.().catch(() => []) ?? [];

  const targetOf = (answer: RevertResult | null) => (answer?.success ? revertTarget(answer.envelope.data) : null);
  const { nameOf, isNewer } = setupNames(saved, [...apps.recorded, targetOf(revert), targetOf(earlier)].filter((run) => run !== null));
  const offers: UndoOffer[] = [];
  /** Add a part to the undo of its setup. */
  const add = (runId: string | null, part: Partial<UndoOffer>) => {
    const same = runId && offers.find((offer) => offer.runId === runId);
    if (same) Object.assign(same, part);
    else offers.push({ runId, setup: nameOf(runId), ...part });
  };
  const restoreIsReady = (answer: RevertResult | null): answer is RevertResult => !!answer?.success && previewRunFiles(answer, targetOf(answer), true).state === 'ready';

  if (restoreIsReady(revert)) add(targetOf(revert), { revert });
  if (restoreIsReady(earlier)) add(targetOf(earlier), { revert: earlier, skipPending: true });
  if (apps.runId) add(apps.runId, { rollback: apps.rollback });
  // Setups of unknown order keep the order above.
  offers.sort((a, b) => (!a.runId || !b.runId ? 0 : isNewer(a.runId, b.runId) ? -1 : isNewer(b.runId, a.runId) ? 1 : 0));

  const notes: UndoOutlook['others'] = [
    earlier && !earlier.success ? { text: `Endstate could not look for settings of an earlier setup. ${refusalText(engineRefusal(earlier))}` } : null,
    apps.failed ? { text: `Endstate could not look for apps to undo. ${refusalText(apps.failed)}` } : null,
  ].filter((note) => note !== null);

  if (!revert.success) {
    const refusal = undoRefusal(revert, 'preview');
    const records = recordsRefusal(apps.rollback);
    if (records) return { ...NOTHING, nameOf, obstacle: records };
    return { main: null, nameOf, obstacle: refusal.offerUndo && tried ? tried : refusal, others: [...offers.map(beside), ...notes] };
  }
  if (waits) {
    const waiting = targetOf(revert);
    const card = offers.find((offer) => offer.runId === waiting);
    // The setup's apps can go although its settings wait, so its card shows both.
    if (card && waiting) card.revert = revert;
    else {
      const title = waiting ? `The settings of ${nameOf(waiting)} cannot be undone right now` : waits.title;
      const newer = offers[0]?.runId && waiting && isNewer(offers[0].runId, waiting);
      if (!newer) return { main: null, nameOf, obstacle: { ...waits, title }, others: [...offers.map(beside), ...notes] };
      notes.unshift({ text: `${title}. ${refusalText(waits)}` });
    }
  }
  const [main = null, ...older] = offers;
  return {
    main, nameOf, others: [...older.map(beside), ...(main ? notes : [])],
    obstacle: main ? null : apps.failed ?? null,
    empty: revert.envelope.data,
  };
}

/** Look at what a setup's own "Undo settings" can undo: that setup's settings and no other's. */
export async function lookAtOwnUndo(sources: UndoSources, runId: string, tried?: UndoRefusal | null): Promise<UndoOutlook> {
  const outlook = { ...NOTHING, nameOf: (named: string | null) => (named === runId ? 'this setup' : 'another setup') };
  const own = { runId, setup: 'this setup' };
  const revert = await asked(() => sources.revert(true));
  const ownRollback = async () => (sources.rollback ? asked(() => sources.rollback!(runId, true)) : undefined);
  if (!revert.success) {
    const rollback = await ownRollback();
    const refusal = ownRefusal(revert, rollback);
    const again = tried && needsRecovery(revert.envelope?.error) && !recordsRefusal(rollback);
    return { ...outlook, obstacle: again ? { ...tried, offerUndo: false, nextStep: [tried.nextStep, refusal.nextStep].filter(Boolean).join(' ') } : refusal };
  }
  const files = previewRunFiles(revert, runId, true);
  if (files.state === 'ready') return { ...outlook, main: { ...own, revert } };
  if (files.state === 'held' && !files.data) return { ...outlook, leftAlone: files.refusal!.message };
  // Settings that went through the package generation have their undo in the rollback.
  const rollback = await ownRollback();
  if (rollback && !rollbackFoundNoRun(rollback) && (!rollback.success || rollbackHasChanges(rollback))) {
    return { ...outlook, main: { ...own, rollback } };
  }
  return files.state === 'none' ? { ...outlook, empty: files.data }
    : { ...outlook, obstacle: waitingRefusal(pendingItemsOf(files.data!, runId)) };
}
