/**
 * A setup run is undone by two commands: `rollback --run-id` for its packages and app preferences,
 * and `revert` for its restored settings and files. `revert` takes no run id and undoes the newest
 * restore, so its answer counts for a run only when it names that run.
 */
import type { EngineExecResult } from './engine-exec';
import type { ApplyAction, EndstateEnvelope, EndstateRevertData, PortableSettingResult, RevertResultItem } from '../types';
import { allEntries } from './join-apps';
import { pendingUndoItems, undoRefusal } from './undo-refusal';

export type RevertResult = EngineExecResult<EndstateEnvelope<EndstateRevertData>>;

/**
 * The part of a run's undo that `revert` does. ready: a preview lists changes. done: they are
 * undone. waiting: some are, the rest wait for their desktop. held: no live revert was tried.
 * failed: the live undo of this part did not finish.
 */
export interface FilesUndo {
  state: 'none' | 'ready' | 'done' | 'waiting' | 'held' | 'failed';
  data?: EndstateRevertData;
  reason?: string;
  backupLocation?: string;
  /** The live revert returned no answer of the engine's, so nothing says whether it changed files. */
  unknown?: boolean;
}

const NO_RESULT = 'Endstate returned no result.';
const NOT_THIS_SETUP = 'The latest settings restore is not from this setup, so it is left alone.';
const NOT_TIED = 'Endstate does not tie the settings left to undo to this setup, so they are left alone.';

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

/** Why a run leaves a preview alone that has something to undo but does not name that run. */
export function leftAloneReason(data: EndstateRevertData): string {
  return revertTarget(data) ? NOT_THIS_SETUP : NOT_TIED;
}

/** Whether a revert answer has anything left to undo, for any run. */
export function revertHasSomething(data: EndstateRevertData): boolean {
  return !!data.revertedRestoreRunId || data.revertCount > 0 || pendingUndoItems(data).length > 0;
}

/**
 * What a revert preview means for one run. `restored` says that the run's own data shows a
 * restore: only then is a preview that cannot be used worth a word to the person.
 */
export function previewRunFiles(result: RevertResult | undefined, runId: string, restored: boolean): FilesUndo {
  const held = (reason: string): FilesUndo => (restored ? { state: 'held', reason } : { state: 'none' });
  if (result && !result.success) {
    const refusal = undoRefusal(result.envelope?.error, 'preview');
    if (!refusal) return held(result.error.message);
    // The refusal's own next step names a button of the undo screen, which this card does not have.
    return held(refusal.offerUndo
      ? `${refusal.message} Undo changes, in the profile list, can finish it.`
      : [refusal.message, refusal.nextStep].filter(Boolean).join(' '));
  }
  const data = result?.envelope?.data;
  if (!data?.results) return held(NO_RESULT);
  if (revertTarget(data) === runId) {
    if (!data.revertedRestoreRunId) return { state: 'held', reason: 'These settings cannot be undone right now.', data };
    return revertChanges(data).length || data.keptCount ? { state: 'ready', data } : { state: 'none' };
  }
  return revertHasSomething(data) ? held(leftAloneReason(data)) : { state: 'none' };
}

/** What a live revert did, for the run that its preview named. */
export function runFilesResult(result: RevertResult | undefined, runId: string): FilesUndo {
  if (result && !result.success) {
    const refusal = undoRefusal(result.envelope?.error, 'live');
    const backup = result.envelope?.error?.detail?.backupLocation;
    return {
      state: 'failed',
      reason: refusal ? [refusal.message, refusal.nextStep].filter(Boolean).join(' ') : result.error.message,
      ...(typeof backup === 'string' && backup ? { backupLocation: backup } : {}),
      ...(result.envelope?.error ? {} : { unknown: true }),
    };
  }
  const data = result?.envelope?.data;
  if (!data?.results) return { state: 'failed', reason: NO_RESULT, unknown: true };
  const backupLocation = data.revertCount > 0 && data.backupLocation ? data.backupLocation : undefined;
  if (data.revertedRestoreRunId && data.revertedRestoreRunId !== runId) {
    return { state: 'failed', reason: 'Endstate undid another settings restore than the preview named.', data, backupLocation };
  }
  if (data.failCount > 0) {
    const total = data.revertCount + data.skipCount + data.failCount;
    return { state: 'failed', reason: `Endstate could not undo ${data.failCount} of ${total} settings.`, data, backupLocation };
  }
  return { state: pendingUndoItems(data).length ? 'waiting' : 'done', data, backupLocation };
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
