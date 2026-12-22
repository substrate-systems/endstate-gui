import type { EndstateEnvelope, EndstateError, EndstateRevertData, RevertResultItem } from '../types';
import type { EngineExecResult } from './engine-exec';

/** What the undo screen says when the engine refuses an undo or returns no answer. */
export interface UndoRefusal {
  title: string;
  message: string;
  /** What the person can do next; null when the engine gave no remediation and the screen has none of its own. */
  nextStep: string | null;
  /** The engine's technical words. */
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

/**
 * Whether the engine says that an interrupted restore has to be finished first. `recovery_failed` does
 * not say so: the engine could not open its restore records at all.
 */
export function needsRecovery(error: EndstateError | null | undefined): boolean {
  return error?.detail?.reason === 'recovery_required';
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

/** What an undo that finishes an interrupted restore does next: no answer names it beforehand. */
export const GOES_ON = 'If that works, Undo goes on to the newest finished restore, which Endstate can only name afterwards.';

/**
 * Word a failed revert. The engine's message comes first, and its stable `error.detail.reason` picks
 * what the screen adds; the message text is free-form and never read.
 */
export function undoRefusal(answer: FailedAnswer, stage: 'preview' | 'live'): UndoRefusal {
  const error = answer.envelope?.error;
  const refusal = engineRefusal(answer);

  if (error?.detail?.reason === 'target_changed_since_restore') {
    return {
      title: 'Nothing was undone',
      message: 'A settings file was edited after Endstate restored it.',
      nextStep: refusal.nextStep ?? 'Change the setting back to the value setup wrote or to its earlier value, then undo again.',
      offerUndo: false,
    };
  }
  if (!needsRecovery(error)) return refusal;
  if (stage === 'preview') {
    // The engine's own remediation here talks of previewing a revert; the screen's next step is its Undo button.
    return {
      ...refusal, title: 'Undo has to finish a restore first', nextStep: 'Choose Undo to try to put back what it changed.', offerUndo: true,
    };
  }
  return {
    ...refusal, title: 'Nothing was undone', offerUndo: true, tried: true,
    nextStep: [refusal.nextStep, 'A restore was interrupted, and Undo has to finish it first.'].filter(Boolean).join(' '),
  };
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
