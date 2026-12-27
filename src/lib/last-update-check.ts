/**
 * The number of updates that the last look found, for the start screen. The engine does not keep its
 * answer, so the app keeps the number with its time. Nothing stored means that nobody looked, never 0.
 */

import { getItem, setItem } from './storage';

const KEY = 'endstate-last-update-check';

export interface LastUpdateCheck {
  checkedAt: string;
  count: number;
}

export function loadLastUpdateCheck(): LastUpdateCheck | null {
  try {
    const stored = JSON.parse(getItem(KEY) ?? 'null') as Partial<LastUpdateCheck> | null;
    const { checkedAt, count } = stored ?? {};
    if (typeof checkedAt !== 'string' || Number.isNaN(Date.parse(checkedAt))) return null;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) return null;
    return { checkedAt, count };
  } catch {
    return null;
  }
}

/** `null` when the number no longer holds, for example because apps were updated. */
export function saveLastUpdateCheck(check: LastUpdateCheck | null): void {
  try {
    setItem(KEY, JSON.stringify(check));
  } catch (err) {
    // The number is only a reminder on the start screen. The person sees the answer itself.
    console.warn('Could not keep the number of the last look for updates:', err);
  }
}
