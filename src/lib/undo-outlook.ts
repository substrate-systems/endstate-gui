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
import { quotedName } from './setup-text';
import {
  asked, emptyRestore, ownRefusal, previewRunFiles, recordsRefusal, revertTarget, rollbackCanRun, rollbackFoundNoRun, rollbackHasChanges,
  rollbackNotes, type RevertResult, type RollbackResult,
} from './run-undo';
import {
  engineRefusal, listed, needsRecovery, onlyPendingUndo, pendingItemsOf, refusalText, SET_UP_AGAIN, undoRefusal, waitingRefusal, type FailedAnswer, type UndoRefusal,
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
  /** The setup as the screen names it, such as "an earlier setup (“Work”, 3 days ago)". */
  setup: string;
  rollback?: RollbackResult;
  revert?: RevertResult;
  /** The revert passes over a newer setup in which every setting has to wait. */
  skipPending?: boolean;
  /** The revert has nothing to put back of this setup now, and has to pass it to reach an older one. */
  passes?: boolean;
  /** The engine's history says that the setup activated a Home Manager configuration. Not set when no record says so. */
  homeManager?: boolean;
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
      quotedName(saved.find((setup) => setup.runId === runId)?.profileName),
      time !== undefined && formatRelativeTime(new Date(time).toISOString()),
    ].filter(Boolean).join(', ');
    if (!facts) return 'a setup that this app has no record of';
    const which = known.some((other) => isNewer(other, runId)) ? 'an earlier setup'
      : newestFirst[0]?.runId === runId ? 'your last setup' : 'a setup';
    return `${which} (${facts})`;
  };
  return { nameOf, isNewer };
}

type RunRecord = EndstateGenerationsData['generations'][number];

/** What the engine's history says about the apps of setups. */
interface AppsLook {
  /** Every run that changed apps, newest first. */
  recorded: string[];
  /** The records of one run. Without a history that could be read, there are none. */
  recordsOf?: (runId: string) => RunRecord[];
  /** The newest setup that is not undone, and what its rollback answers. */
  runId?: string;
  rollback?: RollbackResult;
  /** The history could not be read, or the engine refuses every run in it that no record calls undone. */
  failed?: UndoRefusal;
  /** A run that no rollback by run id undoes stands before all `older` ones. */
  blocked?: { runId: string; cause: string; homeManager: boolean; older: boolean };
}

/** The run activated Home Manager or changed packages, and left nothing that a rollback by run id goes back to. */
const hasNoWayBack = ({ native, addedRefs, backend, homeManager }: RunRecord) =>
  !native && !addedRefs?.length && (!!homeManager || (!!addedRefs && backend !== 'settings'));

const activatedHome = ({ homeManager }: RunRecord) => !!homeManager && !homeManager.activationFailed;

/**
 * Whether later rollbacks to an older state took back what this record holds. They name no run. An
 * engine that does not say how far they went proves nothing.
 */
function takenBack(record: RunRecord, records: RunRecord[]): boolean {
  const later = records.slice(0, records.indexOf(record)).filter((other) => other.rollback);
  if (record.native) return later.some(({ revertedNativeAfter }) => revertedNativeAfter !== undefined && revertedNativeAfter < (record.number ?? 0));
  return !!record.addedRefs?.length && record.addedRefs.every((ref) => later.some((other) => other.backend === record.backend && other.removedRefs?.includes(ref)));
}

/** The engine's history: every run that changed apps, and those that no record shows undone, both newest first. */
async function readHistory(generations: NonNullable<UndoSources['generations']>) {
  const answer = await asked(generations);
  if (!answer.success) return { failed: { ...engineRefusal(answer), title: 'Endstate could not look for apps to undo' } };
  const records = answer.envelope.data.generations;
  const undone = new Set(records.map((record) => record.revertsRunId));
  const recorded = [...new Set(records.flatMap((record) => (record.runId && !record.rollback ? record.runId : [])))];
  const recordsOf = (runId: string) => records.filter((record) => record.runId === runId && !record.rollback);
  const open = recorded.filter((runId) => !undone.has(runId) && !recordsOf(runId).every((record) => takenBack(record, records)));
  return { recordsOf, recorded, open };
}

/** Whether the engine's history says that this run activated a Home Manager configuration. */
export async function ranHomeManager({ generations }: Pick<UndoSources, 'generations'>, runId: string): Promise<boolean> {
  if (!generations) return false;
  const { recordsOf } = await readHistory(generations);
  return !!recordsOf?.(runId).some(activatedHome);
}

async function lookAtApps({ rollback, generations }: UndoSources): Promise<AppsLook> {
  if (!rollback || !generations) return { recorded: [] };
  const { failed, recordsOf, recorded, open } = await readHistory(generations);
  if (failed) return { recorded: [], failed };
  const refusals: UndoRefusal[] = [];
  for (const [index, runId] of open.entries()) {
    // Runs that a rollback to an older generation passed over are done too, but not every engine records how far it went.
    const answer = await asked(() => rollback(runId, true));
    if (answer.success || !rollbackFoundNoRun(answer)) return { recorded, recordsOf, runId, rollback: answer };
    const refusal = engineRefusal(answer);
    const own = recordsOf(runId);
    if (own.every(hasNoWayBack)) {
      return { recorded, recordsOf, blocked: { runId, cause: refusal.message, homeManager: own.some((record) => record.homeManager), older: index + 1 < open.length } };
    }
    refusals.push(refusal);
  }
  if (!refusals.length) return { recorded, recordsOf };
  const words = (part: 'message' | 'nextStep') => [...new Set(refusals.map((refusal) => refusal[part]))].filter(Boolean).join(' ');
  return { recorded, recordsOf, failed: { title: 'Endstate found no apps to undo', message: words('message'), nextStep: words('nextStep') || null, offerUndo: false } };
}

/** Why apps stay behind a run that no rollback by run id undoes. */
function blockedRefusal({ cause, homeManager, older }: NonNullable<AppsLook['blocked']>, setup: string): UndoRefusal {
  const change = homeManager ? 'a Home Manager change' : 'a package change';
  return {
    title: older ? `Endstate cannot undo apps past ${change}` : `Endstate cannot undo ${change} from here`,
    message: `${setup[0].toUpperCase()}${setup.slice(1)} ${homeManager ? 'activated a Home Manager configuration' : 'changed packages without adding one'}.${older
      ? ' Endstate undoes setups from the newest back, and this app cannot undo that one, so the apps of earlier setups stay.' : ''}`,
    nextStep: SET_UP_AGAIN,
    cause,
    offerUndo: false,
  };
}

/** Whether settings of the offered setup have to wait. */
export function offerWaits({ revert, runId }: UndoOffer): boolean {
  return !!revert?.success && pendingItemsOf(revert.envelope.data, runId).length > 0;
}

/** An undo beside the one on screen, in words; only what the engine can do now is offered. */
function beside(offer: UndoOffer): UndoOutlook['others'][number] {
  const { rollback, revert, setup, passes } = offer;
  if (passes) {
    return { text: `Endstate ${offerWaits(offer) ? `cannot undo settings of ${setup} right now` : `has no settings of ${setup} to put back`}, and has to pass that setup before it undoes settings of earlier ones.`, offer };
  }
  const data = rollback && rollbackHasChanges(rollback) ? rollback.envelope?.data : undefined;
  const parts = [
    (data?.removedRefs?.length || data?.removedPackages?.length || data?.toNative) && 'apps',
    data?.additions?.some(({ status }) => status === 'planned') && 'extensions and tools',
    data?.settings?.some((item) => item.status === 'planned') && 'app preferences',
    revert && 'settings',
  ].filter((part) => typeof part === 'string');
  if (parts.length) return { text: `The ${listed(parts)} of ${setup} can be undone.`, offer };
  if (rollback && rollbackCanRun(rollback)) return { text: `Endstate names nothing of ${setup} to undo, and has to pass that setup before it undoes earlier ones.`, offer };
  const why = rollback?.success ? rollbackNotes(rollback).join(' ') : refusalText(engineRefusal(rollback as FailedAnswer));
  return { text: `The apps of ${setup} cannot be undone yet. ${why}`.trim() };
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
    // An activation that failed is no proof: the engine does not know what it replaced.
    else offers.push({ runId, setup: nameOf(runId), ...part, ...(runId && apps.recordsOf?.(runId).some(activatedHome) && { homeManager: true }) });
  };
  const restoreIsReady = (answer: RevertResult | null): answer is RevertResult => !!answer?.success && previewRunFiles(answer, targetOf(answer), true).state === 'ready';

  if (restoreIsReady(revert)) add(targetOf(revert), { revert });
  if (restoreIsReady(earlier)) add(targetOf(earlier), { revert: earlier, skipPending: true });
  if (apps.runId) add(apps.runId, { rollback: apps.rollback });
  // After the undo of the same setup's apps, because it leads on to older setups. Past settings that wait,
  // only an engine that can leave them behind leads on.
  const last = waits ? earlier : revert;
  const passed = emptyRestore(last);
  if (passed) offers.push({ runId: passed, setup: nameOf(passed), revert: last!, passes: true, ...(waits && { skipPending: true }) });
  // Setups of unknown order keep the order above.
  offers.sort((a, b) => (!a.runId || !b.runId ? 0 : isNewer(a.runId, b.runId) ? -1 : isNewer(b.runId, a.runId) ? 1 : 0));

  const noApps = apps.blocked ? blockedRefusal(apps.blocked, nameOf(apps.blocked.runId)) : apps.failed;
  const notes: UndoOutlook['others'] = [
    earlier && !earlier.success ? { text: `Endstate could not look for settings of an earlier setup. ${refusalText(engineRefusal(earlier))}` } : null,
    noApps ? { text: `${noApps.title}. ${refusalText(noApps)}` } : null,
  ].filter((note) => note !== null);

  if (!revert.success) {
    const refusal = undoRefusal(revert);
    const records = recordsRefusal(apps.rollback);
    // The preview of the revert knows only that a restore was interrupted, and here the rollback has said more.
    const obstacle = records ? { ...records, cause: refusal.offerUndo ? undefined : refusal.cause } : refusal.offerUndo && tried ? tried : refusal;
    const possible = records ? offers.filter((offer) => offer.rollback !== apps.rollback || rollbackHasChanges(offer.rollback!)) : offers;
    return { main: null, nameOf, obstacle, others: [...possible.map(beside), ...notes] };
  }
  if (waits) {
    const waiting = targetOf(revert);
    const card = offers.find((offer) => offer.runId === waiting && offer.rollback);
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
  // An answer that names this setup also says that nothing of its settings goes back. One that names none says nothing of it.
  if (main?.rollback && !main.revert && main.runId === targetOf(revert)) main.revert = revert;
  return {
    main, nameOf, others: [...older.map(beside), ...(main ? notes : [])],
    obstacle: main ? null : noApps ?? null,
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
  const waits = files.state === 'held';
  if (rollback && !rollbackFoundNoRun(rollback) && (!waits || !rollback.success || rollbackHasChanges(rollback))) {
    return { ...outlook, main: { ...own, rollback, ...(waits && { revert }) } };
  }
  if (waits) return { ...outlook, obstacle: waitingRefusal(pendingItemsOf(files.data!, runId)) };
  if (rollback && !rollback.success && sources.generations) {
    // A refused run that the history still holds has something to undo, whatever stands before it.
    const { failed, open } = await readHistory(sources.generations);
    if (failed) return { ...outlook, obstacle: failed };
    if (open.includes(runId)) return { ...outlook, obstacle: { ...engineRefusal(rollback), title: 'The apps of this setup cannot be undone now' } };
  }
  return { ...outlook, empty: files.data };
}
