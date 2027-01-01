/** How long something goes on, in seconds and in words, for a page that says that it still works. */

import { useEffect, useRef, useState } from 'react';
import { MS, motionAllowed } from './motion';

/** After this many seconds a wait is a long one, and the page says so. */
export const LONG = 60;

/** "14 s", and after a minute "1 min 40 s". */
export const secondsInWords = (seconds: number): string => (seconds < LONG ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`);

/** When what goes on now began. Each other `what` begins anew. */
function useBegan(what: string | null): number {
  const began = useRef({ what, at: Date.now() });
  if (began.current.what !== what) began.current = { what, at: Date.now() };
  return began.current.at;
}

/** The whole seconds since then. The clock of the computer counts them, so a page that slept is right again at once. */
export function useSecondsSince(since: number): number {
  const passed = () => Math.max(0, Math.floor((Date.now() - since) / 1000));
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((count) => count + 1), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return passed();
}

/** True for a moment after `on` has ended, so that what stood there can fade. Never where nothing may move. */
function useLeaves(on: boolean): boolean {
  const [was, setWas] = useState(on);
  const [leaves, setLeaves] = useState(false);
  if (was !== on) {
    setWas(on);
    setLeaves(!on && motionAllowed());
  }
  useEffect(() => {
    if (!leaves) return;
    const end = setTimeout(() => setLeaves(false), MS.vanish);
    return () => clearTimeout(end);
  }, [leaves]);
  return leaves;
}

export interface ShownStep<Step> {
  step: Step;
  /** When it began, in milliseconds. */
  since: number;
  /** It is over, and it fades with the words that it had. */
  leaves: boolean;
}

/** The step that a card shows, and since when. Another `of` begins the time anew, and another step alone does not. */
export function useShownStep<Step extends string>(step: Step | null, of: string): ShownStep<Step> | null {
  const leaves = useLeaves(step !== null);
  const last = useRef<{ step: Step; of: string } | null>(null);
  if (step !== null) last.current = { step, of };
  const since = useBegan(last.current?.of ?? null);
  return last.current && (step !== null || leaves) ? { step: last.current.step, since, leaves } : null;
}
