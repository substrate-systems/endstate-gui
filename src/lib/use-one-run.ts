import { useCallback, useRef } from 'react';

/**
 * One click starts one run. A double-press delivers its second click before React has drawn
 * the first one's result, so a disabled button or a phase in state is not enough: the second
 * click still reaches the handler that was drawn before the first. This latch is a ref, so it
 * closes at once, and it opens again when the run ends, however it ends. A press that arrives
 * while a run is in flight starts nothing and returns undefined.
 */
export function useOneRun() {
  const inFlight = useRef(false);
  return useCallback(async <T,>(start: () => Promise<T>): Promise<T | undefined> => {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    try {
      return await start();
    } finally {
      inFlight.current = false;
    }
  }, []);
}
