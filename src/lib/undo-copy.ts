/**
 * Words that more than one route to the same undo shows: the command palette, the profile list and
 * the setup card. They live here so no route words the undo its own way.
 */

/** The action that starts an undo of the last setup, wherever it is offered. */
export const UNDO_LABEL = 'Undo changes';

/**
 * The verdict of an undo that finished. A package undo leaves the configuration files that the
 * setup restored where they are, so "Undo complete" holds only when no such file remains: the
 * verdict says what was undone and what stays.
 */
export function undoneVerdict(restoredSettingsRemain: boolean): string {
  return restoredSettingsRemain ? 'App installs undone, restored settings stay' : 'Undo complete';
}
