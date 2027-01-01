/** A page that holds a recovery key which nobody has kept yet. Nothing takes it away: no shortcut, no opened file and no way back.
 *  Whoever holds a page without need keeps the person on it, until they close the window and say yes to the question. */
import { useSyncExternalStore } from 'react';

let holds = 0;
const listeners = new Set<() => void>();
function hold(by: 1 | -1) {
  holds += by;
  for (const listener of [...listeners]) listener();
}

export function holdPage(): () => void {
  hold(1);
  let isHeld = true;
  return () => {
    if (!isHeld) return;
    isHeld = false;
    hold(-1);
  };
}

export const isPageHeld = (): boolean => holds > 0;

export const usePageHeld = (): boolean => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, isPageHeld);
