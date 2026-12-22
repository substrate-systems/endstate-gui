/**
 * A setup run is undone by two commands: `rollback --run-id` for its packages and app preferences,
 * and `revert` for its restored settings and files. `revert` takes no run id and undoes the newest
 * restore, so its answer counts for a run only when it names that run.
 */
import type { EngineExecResult } from './engine-exec';
import type { ApplyAction, EndstateEnvelope, EndstateRevertData, EndstateRollbackData, PortableSettingResult, RevertResultItem } from '../types';
import { allEntries } from './join-apps';
import { engineRefusal, needsRecovery, pendingItemsOf, pendingUndoItems, undoRefusal, type FailedAnswer, type UndoRefusal } from './undo-refusal';

export type RevertResult = EngineExecResult<EndstateEnvelope<EndstateRevertData>>;
export type RollbackResult = EngineExecResult<EndstateEnvelope<EndstateRollbackData>>;

/**
 * The part of a run's undo that `revert` does. ready: a preview lists changes. done: they are
 * undone. waiting: some are, the rest wait for their desktop. held: no live revert was tried.
 * failed: the live undo of this part did not finish.
 */
export interface FilesUndo {
  state: 'none' | 'ready' | 'done' | 'waiting' | 'held' | 'failed';
  data?: EndstateRevertData;
  /** Why this part is held, failed or waits as a whole. */
  refusal?: UndoRefusal;
  backupLocation?: string;
  /** The live revert returned no answer of the engine's, so nothing says whether it changed files. */
  unknown?: boolean;
}

const NO_RESULT = 'Endstate returned no result.';
const NOT_THIS_SETUP = 'The latest settings restore is not from this setup, so it is left alone.';
const NOTHING_LEFT = 'Endstate found no settings of this setup to undo.';
const NOT_TIED = 'Endstate does not tie the settings left to undo to this setup, so they are left alone.';

const refused = (message: string, title = 'Nothing was undone'): UndoRefusal =>
  ({ title, message, nextStep: null, offerUndo: false });

/** Call the engine, with a call that throws or returns no data as a failed answer, so that no caller can lose one. */
export async function asked<T extends { data?: unknown }>(call: () => Promise<EngineExecResult<T>>): Promise<EngineExecResult<T>> {
  try {
    const answer = await call();
    return answer && (!answer.success || answer.envelope?.data) ? answer
      : { success: false, error: { kind: 'command_failed', message: NO_RESULT } };
  } catch (failure) {
    return { success: false, error: { kind: 'command_failed', message: failure instanceof Error ? failure.message : String(failure) } };
  }
}

/** The entries of a preview that a live revert would change. */
export function revertChanges(data: EndstateRevertData): RevertResultItem[] {
  return data.results.filter((item) => !['skip', 'skipped', 'pending', 'kept'].includes(item.status));
}

/**
 * The restore run that a revert answer is about: the one it names, or, when every entry waits, the
 * one that all waiting entries belong to. Null when it names none or several.
 */
export function revertTarget(data: EndstateRevertData): string | null {
  if (data.revertedRestoreRunId) return data.revertedRestoreRunId;
  const waiting = pendingUndoItems(data);
  const run = waiting[0]?.restoreRunId;
  return data.revertCount === 0 && run && waiting.every((item) => item.restoreRunId === run) ? run : null;
}

/** Whether a revert answer has anything left to undo, for any run. */
function revertHasSomething(data: EndstateRevertData): boolean {
  return !!data.revertedRestoreRunId || data.revertCount > 0 || pendingUndoItems(data).length > 0;
}

/**
 * Why a setup's settings cannot be undone by themselves. An interrupted restore is finished only from
 * "Undo changes", because a live revert then goes on to the newest finished restore, which can be
 * another setup's, or by a rollback that says so. A rollback that the same records hold back has said
 * what to do.
 */
export function ownRefusal(revert: FailedAnswer, rollback?: RollbackResult | null): UndoRefusal {
  const refusal = undoRefusal(revert, 'preview');
  if (!refusal.offerUndo) return refusal;
  if (recordsRefusal(rollback)) return { ...refusal, offerUndo: false, nextStep: null, cause: undefined };
  return {
    ...refusal, offerUndo: false,
    nextStep: finishesRestore(rollback) ? 'The undo of the app preferences finishes it first. Then preview the undo again.'
      : 'Undo changes, in the profile list, tries to finish it first.',
  };
}

/**
 * What a revert preview means for one run; null stands for a revert that names no run, which only
 * undoes an interrupted restore. `restored` says that the run's own data shows a restore: only then
 * is a preview that cannot be used worth a word to the person. `rollback` is the run's other part.
 */
export function previewRunFiles(result: RevertResult, runId: string | null, restored: boolean, rollback?: RollbackResult | null): FilesUndo {
  const held = (refusal: UndoRefusal, data?: EndstateRevertData): FilesUndo => (restored ? { state: 'held', refusal, data } : { state: 'none' });
  if (!result.success) return held(ownRefusal(result, rollback));
  const data = result.envelope.data;
  const named = revertTarget(data) === runId && (!!data.revertedRestoreRunId || data.revertCount > 0);
  if (named && revertChanges(data).length) return { state: 'ready', data };
  // The run's settings can wait beside entries that need no undo, or beside an older restore that the revert names.
  const waiting = pendingItemsOf(data, runId);
  if (waiting.length && (named || runId === null || waiting.some((item) => item.restoreRunId))) {
    return { state: 'held', refusal: refused('These settings cannot be undone right now.'), data };
  }
  if (named) return { state: 'none', data };
  return revertHasSomething(data) ? held(refused(revertTarget(data) ? NOT_THIS_SETUP : NOT_TIED)) : { state: 'none', data };
}

/** What a live revert did. `runId` is what its preview named; without it, any run counts. */
function runFilesResult(result: RevertResult, runId?: string | null): FilesUndo {
  if (!result.success) {
    const backup = result.envelope?.error?.detail?.backupLocation;
    return {
      state: 'failed',
      refusal: undoRefusal(result, 'live'),
      ...(typeof backup === 'string' && backup ? { backupLocation: backup } : {}),
      ...(result.envelope?.error ? {} : { unknown: true }),
    };
  }
  const data = result.envelope.data;
  const backupLocation = data.revertCount > 0 && data.backupLocation ? data.backupLocation : undefined;
  const waits = pendingItemsOf(data, data.revertedRestoreRunId ?? runId ?? revertTarget(data)).length > 0;
  if (runId !== undefined && data.revertedRestoreRunId !== runId && !waits) {
    return data.revertedRestoreRunId || data.revertCount > 0
      ? { state: 'failed', refusal: refused('Endstate undid another settings restore than the preview named.', 'Something went wrong'), data, backupLocation }
      : { state: 'failed', refusal: refused(NOTHING_LEFT), data };
  }
  if (data.failCount > 0) {
    const total = data.revertCount + data.skipCount + data.failCount;
    return { state: 'failed', refusal: refused(`Endstate could not undo ${data.failCount} of ${total} settings.`, 'Completed with errors'), data, backupLocation };
  }
  return { state: waits ? 'waiting' : 'done', data, backupLocation };
}

/**
 * Undo the settings of the run that a preview named. `revert` takes no run id, so the newest restore
 * is looked at again right before it changes anything, and only the same run is undone.
 */
export async function undoRunFiles(revert: (dryRun: boolean) => Promise<RevertResult>, runId: string | null): Promise<FilesUndo> {
  const again = previewRunFiles(await asked(() => revert(true)), runId, true);
  if (again.state === 'none') return { ...again, refusal: refused(NOTHING_LEFT) };
  if (again.state !== 'ready') return { ...again, state: 'failed', refusal: again.refusal && { ...again.refusal, title: 'Nothing was undone' } };
  return runFilesResult(await asked(() => revert(false)), runId);
}

/**
 * Finish an interrupted restore, which only a live revert does. When the preview no longer asks for
 * that, nothing runs and the answer is null: a live revert would undo a setup that no screen showed.
 */
export async function finishRestore(revert: (dryRun: boolean) => Promise<RevertResult>): Promise<FilesUndo | null> {
  const again = await asked(() => revert(true));
  if (again.success || !needsRecovery(again.envelope?.error)) return null;
  const result = runFilesResult(await asked(() => revert(false)));
  // The restore can be finished although the revert after it was refused, so "nothing was undone" is not known.
  return result.refusal ? { ...result, refusal: { ...result.refusal, title: 'Undo did not finish' } } : result;
}

/**
 * The restore that a revert preview names without anything to put back now: its files were in place
 * already, their backups are gone, the person changed them since, or they wait. Until a live revert has
 * passed it, no older restore can be undone.
 */
export function emptyRestore(result: RevertResult | null): string | null {
  const data = result?.success ? result.envelope.data : null;
  return data && !revertChanges(data).length ? data.revertedRestoreRunId : null;
}

/**
 * Pass a restore that has nothing to put back now. Its settings that wait stay for a later undo. When
 * the preview no longer says so, nothing runs and the answer is null.
 */
export async function passRestore(revert: (dryRun: boolean) => Promise<RevertResult>, runId: string | null): Promise<FilesUndo | null> {
  const again = await asked(() => revert(true));
  return runId && emptyRestore(again) === runId ? runFilesResult(await asked(() => revert(false)), runId) : null;
}

/** Whether a preview names something that the undo would change. */
export function rollbackHasChanges(result: RollbackResult): boolean {
  const data = result.envelope?.data;
  return result.envelope?.success === true && !!data
    && (!!data.removedRefs?.length || !!data.removedPackages?.length || !!data.toNative || !!data.settings?.some((item) => item.status === 'planned'));
}

/**
 * Whether a live rollback went back to the package state that it names. A failed one can name the state that
 * it was to go to. It went there only when it recorded that, or when saving that record is what failed.
 */
export function packagesSwitched(result: RollbackResult | null | undefined): boolean {
  const data = result?.envelope?.data;
  return data?.dryRun === false && !!data.toNative
    && (!!result?.success || !!data.newGeneration || result?.envelope?.error?.code === 'PROVENANCE_WRITE_FAILED');
}

/** Whether a live rollback says that it took something back. `partial` alone says only that something is left. */
export function rollbackReversed(result: RollbackResult | null | undefined): boolean {
  const data = result?.envelope?.data;
  return data?.dryRun === false && (packagesSwitched(result) || !!data.removedRefs?.length || !!data.removedPackages?.length
    || !!data.settings?.some((item) => item.status === 'reverted'));
}

/** The packages that a live rollback could not remove. Without preferences, a rollback that removed none lists them only in its error. */
export function failedPackages(result: RollbackResult | null | undefined): string[] {
  const failed = result?.envelope?.error?.detail?.failed;
  return result?.envelope?.data?.failedRefs ?? (typeof failed === 'string' ? failed.split(', ') : []);
}

/**
 * Whether a live rollback gets the person on: it changes something, or it only records that the run is
 * undone, which older runs wait for. Preferences that are skipped wait, and hold that record back.
 */
export function rollbackCanRun(result: RollbackResult | null): boolean {
  const data = result?.envelope?.data;
  return result?.envelope?.success === true && data?.dryRun === true && !data.partial
    && (rollbackHasChanges(result) || !data.settings?.some((item) => item.status === 'skipped'));
}

/** Whether the engine refuses the run because it is not the newest outstanding one, or none is. */
export function rollbackFoundNoRun(result: RollbackResult): boolean {
  return result.envelope?.error?.code === 'GENERATION_NOT_FOUND';
}

/** What the engine says about a rollback, once each: its error can repeat one warning or several. */
export function rollbackNotes(result: RollbackResult | null | undefined): string[] {
  const message = result && !result.success ? engineRefusal(result).message : undefined;
  // The engine's own rollback result repeats the apply's note about the user bin folder (engines before 2.35.7).
  // An undo may have removed the commands that note advises about, so it is not shown as current.
  return [...new Set(result?.envelope?.data?.warnings?.filter((warning) => warning.code !== 'user_bin_not_on_path').map((warning) => warning.message))]
    .filter((text) => !message?.includes(text));
}

/** Whether a rollback changes something of an interrupted restore back before its own work, or did. */
export function putsRestoreBack(result: RollbackResult | null | undefined): boolean {
  return !!result?.envelope?.data?.warnings?.some((warning) => warning.code === 'interrupted_restore_undone');
}

/**
 * Whether a rollback finishes an interrupted restore, or did. A setting of that restore that changed since is
 * kept, and its warning names no module: one with a module is about an app preference of the run itself.
 */
export function finishesRestore(result: RollbackResult | null | undefined): boolean {
  return putsRestoreBack(result)
    || !!result?.envelope?.data?.warnings?.some((warning) => warning.code === 'setting_conflict' && !warning.moduleId);
}

/**
 * What holds app preferences back in a rollback because of an interrupted restore. It names the record
 * and the ways out, which the revert's own refusal does not, and it proves that the restore cannot be
 * finished now.
 */
export function recordsRefusal(result: RollbackResult | null | undefined): UndoRefusal | null {
  const held = result?.envelope?.data?.warnings?.filter((warning) => warning.code === 'recovery_required') ?? [];
  return held.length ? refused(held.map((warning) => warning.message).join(' '), 'These settings cannot be undone yet') : null;
}

/**
 * Whether the run's own data shows that `rollback` has something of this run to undo. Without the
 * run's apps nothing proves that it does not.
 */
export function runChangedApps(actions: ApplyAction[] | undefined, settings: PortableSettingResult[] | undefined): boolean {
  if (!actions) return true;
  return !!allEntries(actions)?.some((action) => action.status === 'installed')
    || !!settings?.some((setting) => setting.status === 'applied');
}
