/** A page that holds a recovery key which nobody has kept yet. Nothing takes it away: no shortcut, no opened file and no way back.
 *  Whoever holds a page without need keeps the person on it, until they close the window and say yes to the question. */
import { useSyncExternalStore } from 'react';

/** What the page waits for: an account under way, or a key that is on the page. */
export type Hold = 'account' | 'key';

let holds: readonly Hold[] = [];
const listeners = new Set<() => void>();
function become(next: readonly Hold[]) {
  holds = next;
  for (const listener of [...listeners]) listener();
}

export function holdPage(what: Hold = 'key'): () => void {
  become([...holds, what]);
  let isHeld = true;
  return () => {
    if (!isHeld) return;
    isHeld = false;
    const at = holds.indexOf(what);
    become(holds.filter((_, index) => index !== at));
  };
}

export const isPageHeld = (): boolean => holds.length > 0;
const nowHeld = (): Hold | null => (holds.includes('key') ? 'key' : holds[0] ?? null);

export const usePageHeld = (): Hold | null => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, nowHeld);
