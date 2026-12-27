import { ownEntry } from '@/lib/own-entry';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { CaptureStage } from '@/lib/streaming-events';

const STAGE_COPY: Record<CaptureStage, string> = {
  inventory: 'Checking installed apps…',
  settings: 'Collecting settings…',
  packaging: 'Packaging your setup…',
};

const SLOW_CAPTURE_REASSURANCE =
  'Still working — your package manager can take 20 seconds or more on systems with many apps';

export interface CaptureProgressProps {
  stage: CaptureStage | null;
  /** Endstate gives the package manager a moment first. */
  waiting?: boolean;
  /** Another run of Endstate comes first: what this one waits for. */
  waitsFor?: string | null;
}

export function CaptureProgress({ stage, waiting, waitsFor }: CaptureProgressProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const interval = globalThis.setInterval(() => {
      setElapsedSeconds((seconds) => seconds + 1);
    }, 1_000);
    return () => globalThis.clearInterval(interval);
  }, []);

  const stageCopy = waitsFor ? waitsFor : waiting ? 'Waiting a few seconds for the package manager…' : ownEntry(STAGE_COPY, stage) ?? 'Starting capture…';

  return (
    <div className="text-center">
      <p className="inline-flex items-center gap-2.5 text-[15px] text-muted-foreground lg:text-[17px]">
        <span role="progressbar" aria-label="Capture in progress" aria-valuetext={stageCopy} className="inline-flex">
          <Loader2 className="h-4 w-4 animate-spin text-tone motion-reduce:animate-none" aria-hidden="true" />
        </span>
        <span aria-live="polite">{stageCopy}</span>
        <span className="tabular-nums">Elapsed {elapsedSeconds}s</span>
      </p>
      <p className="min-h-[20px] text-[13px] text-muted-foreground">{!waitsFor && elapsedSeconds >= 8 && SLOW_CAPTURE_REASSURANCE}</p>
    </div>
  );
}
