import type { EndstateError, EndstateRevertData, RevertResultItem } from '../types';

/** What the undo screen says when the engine refuses an undo for a reason it names. */
export interface UndoRefusal {
  title: string;
  message: string;
  /** What the person can do next; null when the engine gave no remediation and the screen has none of its own. */
  nextStep: string | null;
  /** True when a live undo, which the preview cannot do, is how the person gets past this refusal. */
  offerUndo: boolean;
  /** True when the only way on is to pass over this run and undo the one before it. */
  offerEarlier?: boolean;
}

/**
 * Map an engine refusal to its own copy. The reason is the engine's stable
 * `error.detail.reason`; the message text is free-form and never read. An
 * unknown reason returns null, so the caller shows the engine's message.
 * `error.detail.diagnostic` is technical text for logs and never reaches this copy.
 */
export function undoRefusal(
  error: EndstateError | null | undefined,
  stage: 'preview' | 'live',
): UndoRefusal | null {
  const reason = error?.detail?.reason;
  const remediation = error?.remediation?.trim() || null;

  if (reason === 'target_changed_since_restore') {
    return {
      title: 'Nothing was undone',
      message: 'A settings file was edited after your last setup.',
      nextStep: remediation ?? 'Change the setting back to the value setup wrote or to its earlier value, then undo again.',
      offerUndo: false,
    };
  }

  if (reason === 'recovery_required') {
    if (stage === 'preview') {
      // The engine's own remediation here talks of previewing a revert; the screen's next step is its Undo button.
      return {
        title: 'Undo has to finish a restore first',
        message: 'A restore was interrupted.',
        nextStep: 'Choose Undo to finish it and undo your last setup.',
        offerUndo: true,
      };
    }
    return {
      title: 'Nothing was undone',
      message: 'A restore was interrupted and Endstate could not finish it.',
      nextStep: remediation,
      offerUndo: false,
    };
  }

  return null;
}

/** The settings that an undo leaves for later, because their desktop cannot change them now. */
export function pendingUndoItems(data: EndstateRevertData): RevertResultItem[] {
  return data.results.filter((item) => item.status === 'pending');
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
  if (data.revertedRestoreRunId || data.revertCount > 0 || pendingUndoItems(data).length === 0) return null;
  const [message = '', ...others] = undoNotes(pendingUndoItems(data));
  return {
    title: 'These settings cannot be undone right now',
    message,
    nextStep: others.join(' ') || null,
    offerUndo: false,
    offerEarlier: true,
  };
}
