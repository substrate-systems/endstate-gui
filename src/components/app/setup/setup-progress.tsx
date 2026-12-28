import { useEffect, useState, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { BoardItem, Look } from '../board/item';
import { SideButton, StepHeading } from '../board/parts';
import { Picture } from '../board/picture';
import { Column } from '../board/room';
import { spokenNames } from './rows';

export type RunState = 'waiting' | 'busy' | 'done' | 'failed' | 'skipped';

/** One app in a run. The state comes from the events of the engine. */
export interface RunRow {
  key: string;
  name: string;
  icon?: string;
  /** The apps that come with it. */
  also?: ReadonlyArray<{ name: string }>;
  state: RunState;
  /** What happens to it now, how it ended, or why it failed. */
  word?: string;
  /** A larger number for what the engine said of later. */
  at?: number;
}

const LOOKS: Record<RunState, { look: Look; words: string }> = {
  waiting: { look: 'wait', words: 'waiting' },
  busy: { look: 'busy', words: 'at work' },
  done: { look: 'plain', words: 'done' },
  failed: { look: 'bad', words: 'failed' },
  skipped: { look: 'out', words: 'not installed' },
};

/** The app as it stands on the board during a run. */
export const runItem = ({ key, name, icon, also, state }: RunRow): BoardItem => ({ key, name, icon, look: LOOKS[state].look, spoken: `${spokenNames({ name, also })}, ${LOOKS[state].words}` });
export const isFinished = ({ state }: RunRow): boolean => state !== 'waiting' && state !== 'busy';

const SLOW_AFTER_MS = 30_000;
/** The engine gives no progress of a download, so a long install looks like one that stopped. */
function SlowNote() {
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    const timer = globalThis.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => globalThis.clearTimeout(timer);
  }, []);
  return isSlow ? <span className="block text-[13.5px] text-muted-foreground">This can take several minutes. Answer if your computer asks for permission.</span> : null;
}

/** What happens now: the app at work, the one that just ended, or what the engine does when it is about none. */
export function NowCard({ busy: atWork, last, text = 'Working' }: { busy?: RunRow; last?: RunRow; text?: string }) {
  const busy = atWork ?? last;
  return (
    <div role="status" className="mx-auto mt-3 flex min-h-[62px] w-full max-w-[420px] items-center gap-3.5 rounded-2xl border border-border bg-card px-4 py-2 lg:mt-5">
      {busy && <Picture item={{ name: busy.name, icon: busy.icon, look: 'plain' }} size={40} />}
      <span className="min-w-0 flex-1 break-words leading-snug">
        {busy && <span className="block text-[15px] font-semibold">{busy.name}</span>}
        <span className="block text-[13.5px] text-muted-foreground">{busy?.word ?? text}</span>
        {atWork && <SlowNote key={atWork.key} />}
      </span>
      <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-tone motion-reduce:animate-none" aria-hidden="true" />
    </div>
  );
}

/** What the engine says, line by line, for a person who asks for it. */
export function Steps({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="mt-4 flex justify-center lg:mt-6"><SideButton aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the steps' : 'Show the steps'}</SideButton></div>
      {open && <div className="mx-auto mt-3 max-h-56 max-w-[640px] overflow-y-auto rounded-2xl border border-border px-4 py-3 text-[13px]" tabIndex={0} role="region" aria-label="Steps">{children}</div>}
    </>
  );
}

/** What Endstate does before there is any app to show. */
export function SetupProgress({ title, sub, text }: { title: string; sub?: ReactNode; text: string }) {
  return (
    <Column aria-busy="true">
      <StepHeading step="working" sub={sub}>{title}</StepHeading>
      <NowCard text={text} />
    </Column>
  );
}
