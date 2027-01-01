/**
 * The lines about an update and about a setup that were cut off. The engine names such an update until the next one
 * starts, and the history keeps such a setup. So a person who looked can go on without the line. The app keeps which one
 * it was, and a later one shows again.
 */

import type { CutOff } from './manage-answer';
import { getItem, setItem } from './storage';

const KEY = 'endstate-hidden-interrupted-update';
const SETUP_KEY = 'endstate-seen-cut-off-setup';

const nameOf = ({ source, ref, since }: CutOff) => JSON.stringify([source, ref, since]);

export const isHidden = (update: CutOff): boolean => getItem(KEY) === nameOf(update);

export const hide = (update: CutOff): void => keep(KEY, nameOf(update));

/** `id` names the run. */
export const isSetupSeen = (id: string): boolean => getItem(SETUP_KEY) === id;
export const noteSetupSeen = (id: string): void => keep(SETUP_KEY, id);

function keep(key: string, value: string): void {
  try {
    setItem(key, value);
  } catch (err) {
    // The line comes back when the screen opens again.
    console.warn('Could not keep that the line was hidden:', err);
  }
}
