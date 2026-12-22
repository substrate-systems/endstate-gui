/**
 * Words that more than one route to the same undo shows: the command palette, the profile list and
 * the setup card. They live here so no route words the undo its own way.
 */

/** The action that starts an undo of the last setup, wherever it is offered. */
export const UNDO_LABEL = 'Undo changes';

/** What of a setup stays after an undo of its apps: nothing, placed files, or not known. */
export type SetupLeftover = 'nothing' | 'files' | 'unknown';

/**
 * What the run's own data shows that an undo of its apps leaves in place. A package undo never
 * reverts the files a run placed: restored configuration files stay with "Undo settings", and a
 * run-selected rollback is package-only for Home Manager, so the files it activated stay too. The
 * rollback result reports neither, so the run's data is the only evidence. With no run at hand,
 * or a preview that placed nothing, the data cannot say what the run left: 'unknown', never
 * 'nothing'.
 */
export function setupLeftover(
  run: {
    dryRun?: boolean;
    homeManager?: { activated?: boolean };
    configResolutions?: ReadonlyArray<{ status: string }>;
  } | null | undefined,
  restoredRows: number,
  /** `revert` has undone what the run restored. Files that Home Manager activated stay. */
  restoreUndone = false,
): SetupLeftover {
  if (!run || run.dryRun) return 'unknown';
  const restored = !restoreUndone && (restoredRows > 0
    || !!run.configResolutions?.some((resolution) => resolution.status === 'restored'));
  const placed = restored || run.homeManager?.activated === true;
  if (placed) return 'files';
  // A settings change whose restoration could not be proven may have left a file partly changed.
  return run.configResolutions?.some((resolution) => resolution.status === 'rollback_failed') ? 'unknown' : 'nothing';
}

/**
 * The verdict of an undo that finished. "Undo complete" holds only when the run's data shows that
 * nothing of the setup remains; otherwise the verdict says what stays, or that it may.
 */
export function undoneVerdict(leftover: SetupLeftover): string {
  if (leftover === 'nothing') return 'Undo complete';
  return leftover === 'files' ? 'Undo finished, settings files stay' : 'Undo finished, other files may stay';
}
