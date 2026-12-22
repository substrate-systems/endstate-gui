import type { EndstateEnvelope, EndstateError, EndstateRevertData, RevertResultItem } from '../types';
import type { EngineExecResult } from './engine-exec';

/** What the undo screen says when the engine refuses an undo or returns no answer. */
export interface UndoRefusal {
  title: string;
  message: string;
  /** What the person can do next; null when the engine gave no remediation and the screen has none of its own. */
  nextStep: string | null;
  /** The engine's technical words, for a refusal whose next step does not name what to change. */
  cause?: string;
  /** True when a live undo, which the preview cannot do, may get the person past this refusal. */
  offerUndo: boolean;
  /** That live undo ran and stopped here, so the screen offers it as another try and promises nothing. */
  tried?: boolean;
}

/** An answer without a usable result: a refusal in the envelope, or a call that failed before one. */
export type FailedAnswer = Extract<EngineExecResult<EndstateEnvelope<unknown>>, { success: false }>;

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** The cause as the engine's detail holds it. Some errors carry it as `reason`, in words and not as a stable code. */
function causeOf(error: EndstateError | null | undefined): string | undefined {
  const reason = text(error?.detail?.reason);
  return text(error?.detail?.diagnostic) ?? (reason?.includes(' ') ? reason : undefined);
}

/** Whether a restore has to be finished before the engine can revert or preview anything. */
export function needsRecovery(error: EndstateError | null | undefined): boolean {
  return error?.detail?.reason === 'recovery_required' || error?.detail?.reason === 'recovery_failed';
}

/** A failed answer in the engine's own words. */
export function engineRefusal(answer: FailedAnswer): UndoRefusal {
  const error = answer.envelope?.error;
  return {
    title: 'Something went wrong',
    message: text(error?.message) ?? text(answer.stderr) ?? text(answer.error.stderr) ?? answer.error.message,
    nextStep: text(error?.remediation) ?? null,
    cause: causeOf(error),
    offerUndo: false,
  };
}

/**
 * Word a failed revert. The engine's stable `error.detail.reason` picks the screen's own copy; the
 * message text is free-form and never read. Every other failure keeps the engine's own words.
 */
export function undoRefusal(answer: FailedAnswer, stage: 'preview' | 'live'): UndoRefusal {
  const error = answer.envelope?.error;
  const remediation = text(error?.remediation) ?? null;

  if (error?.detail?.reason === 'target_changed_since_restore') {
    return {
      title: 'Nothing was undone',
      message: 'A settings file was edited after Endstate restored it.',
      nextStep: remediation ?? 'Change the setting back to the value setup wrote or to its earlier value, then undo again.',
      offerUndo: false,
    };
  }

  if (needsRecovery(error)) {
    if (stage === 'preview') {
      // The engine's own remediation here talks of previewing a revert; the screen's next step is its Undo button.
      // A live revert goes on to the newest finished restore, and the refusal names neither that one nor this.
      return {
        title: 'Undo has to finish a restore first',
        message: 'A restore was interrupted.',
        nextStep: 'Choose Undo to try to put back what it changed. If that works, Undo goes on to the newest finished restore, which Endstate can only name afterwards.',
        offerUndo: true,
      };
    }
    return {
      title: 'Nothing was undone',
      message: 'A restore was interrupted and Endstate could not finish it.',
      nextStep: remediation,
      // With a target, the remediation names what to change.
      cause: error?.detail?.target ? undefined : causeOf(error),
      offerUndo: true,
      tried: true,
    };
  }

  return engineRefusal(answer);
}

/** A refusal in one paragraph, for a card that has no room for its parts. */
export function refusalText({ message, nextStep, cause }: UndoRefusal): string {
  return [message, nextStep, cause && `Cause: ${cause}`].filter(Boolean).join(' ');
}

/** The settings that an undo leaves for later, because their desktop cannot change them now, of any run. */
export function pendingUndoItems(data: EndstateRevertData): RevertResultItem[] {
  return data.results.filter((item) => item.status === 'pending');
}

/**
 * The waiting settings that belong to one run. An answer can also list those of another restore that
 * was interrupted; they say nothing about this run. An engine that names no run lists only this run's.
 */
export function pendingItemsOf(data: EndstateRevertData, runId: string | null): RevertResultItem[] {
  return pendingUndoItems(data).filter((item) => !item.restoreRunId || item.restoreRunId === runId);
}

/** The settings that changed after the restore: an undo leaves them as they are and is still complete. */
export function keptUndoItems(data: EndstateRevertData): RevertResultItem[] {
  return data.results.filter((item) => item.status === 'kept');
}

/** One line for each distinct cause, with its next step, however many settings share it. */
export function undoNotes(items: RevertResultItem[]): string[] {
  return [...new Set(
    items.map((item) => [item.reason, item.remediation].filter(Boolean).join(' ')),
  )].filter(Boolean);
}

/**
 * Copy for an undo in which every setting has to wait; null when the undo has or had something to do.
 * This is not "nothing to undo", although the engine names no reverted run for it.
 */
export function onlyPendingUndo(data: EndstateRevertData): UndoRefusal | null {
  const items = pendingUndoItems(data);
  return data.revertedRestoreRunId || data.revertCount > 0 || items.length === 0 ? null : waitingRefusal(items);
}

/** Copy for settings that all have to wait, from the engine's cause and next step. */
export function waitingRefusal(items: RevertResultItem[]): UndoRefusal {
  const [message = '', ...others] = undoNotes(items);
  return {
    title: 'These settings cannot be undone right now',
    message,
    nextStep: others.join(' ') || null,
    offerUndo: false,
  };
}
