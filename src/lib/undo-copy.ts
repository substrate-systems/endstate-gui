/**
 * Words that more than one route to the same undo shows: the command palette, the profile list and
 * the setup card. They live here so no route words the undo its own way.
 */

/** The action that starts an undo of the last setup, wherever it is offered. */
export const UNDO_LABEL = 'Undo changes';

/** The verdict of an undo that reversed everything it set out to. */
export const UNDO_COMPLETE = 'Undo complete';
