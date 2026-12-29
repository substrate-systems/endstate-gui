import { ownEntry } from '@/lib/own-entry';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import type { CaptureStage } from '@/lib/streaming-events';

const STAGE_COPY: Record<CaptureStage, string> = {
  inventory: 'Checking installed apps…',
  settings: 'Collecting settings…',
  packaging: 'Packing your save…',
};

const SLOW_CAPTURE_REASSURANCE =
  'Still looking. With many apps this takes longer.';

export interface CaptureProgressProps {
  stage: CaptureStage | null;
  /** Endstate gives the package manager a moment first. */
  waiting?: boolean;
  /** Another run of Endstate comes first: what this one waits for. */
  waitsFor?: string | null;
  /** What the screen shows meanwhile, such as the app that came last. */
  note?: string | null;
}

export function CaptureProgress({ stage, waiting, waitsFor, note }: CaptureProgressProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const interval = globalThis.setInterval(() => {
      setElapsedSeconds((seconds) => seconds + 1);
    }, 1_000);
    return () => globalThis.clearInterval(interval);
  }, []);

  const stageCopy = waitsFor ? waitsFor : waiting ? 'Waiting a few seconds for the package manager…' : ownEntry(STAGE_COPY, stage) ?? 'Starting…';
  // One line: the app that came last says more than the stage. What Endstate waits for goes before both.
  const line = waitsFor || waiting ? stageCopy : note || stageCopy;

  return (
    <div className="text-center">
      <p className="mt-1.5 min-h-[1.4em] truncate text-[15px] leading-snug text-muted-foreground lg:mt-3 lg:text-[17px] lg:leading-snug">
        <span role="progressbar" aria-label="At work" aria-valuetext={stageCopy} />
        <span aria-live="polite" className={cn(line !== stageCopy && 'sr-only')}>{stageCopy}</span>
        {line !== stageCopy && <span>{line}</span>}
      </p>
      {!waitsFor && elapsedSeconds >= 8 && <p className="mt-1 text-[13px] leading-5 text-muted-foreground lg:mt-2">{SLOW_CAPTURE_REASSURANCE} <span className="tabular-nums">{elapsedSeconds} s</span></p>}
    </div>
  );
}
