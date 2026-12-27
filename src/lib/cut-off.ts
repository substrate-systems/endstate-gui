/**
 * The line about an update that was cut off. The engine names it until the next update starts, so a person who
 * checked the app can hide it. The app keeps which one was hidden, and a later one shows again.
 */

import type { CutOff } from './manage-answer';
import { getItem, setItem } from './storage';

const KEY = 'endstate-hidden-interrupted-update';

const nameOf = ({ source, ref, since }: CutOff) => JSON.stringify([source, ref, since]);

export const isHidden = (update: CutOff): boolean => getItem(KEY) === nameOf(update);

export function hide(update: CutOff): void {
  try {
    setItem(KEY, nameOf(update));
  } catch (err) {
    // The line comes back when the screen opens again.
    console.warn('Could not keep that the line was hidden:', err);
  }
}
