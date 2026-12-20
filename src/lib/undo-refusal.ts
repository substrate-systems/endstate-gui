import type { EndstateError } from '../types';

/** What the undo screen says when the engine refuses an undo for a reason it names. */
export interface UndoRefusal {
  title: string;
  message: string;
  /** What the person can do next; null when the engine gave no remediation and the screen has none of its own. */
  nextStep: string | null;
  /** True when a live undo, which the preview cannot do, is how the person gets past this refusal. */
  offerUndo: boolean;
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
      message: 'A settings file was edited after your last setup, so Undo left every file as it is.',
      nextStep: remediation ?? 'Change the setting back to the value setup wrote or to its earlier value, then undo again.',
      offerUndo: false,
    };
  }

  if (reason === 'recovery_required') {
    if (stage === 'preview') {
      // The engine's own remediation here talks of previewing a revert; the screen's next step is its Undo button.
      return {
        title: 'Undo has to finish a restore first',
        message: 'A restore was interrupted, so the settings to undo cannot be listed yet.',
        nextStep: 'Undo finishes the restore first, then undoes your last setup.',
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
