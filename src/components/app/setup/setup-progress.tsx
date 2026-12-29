import { useEffect, useState, type ReactNode } from 'react';
import { Check, LoaderCircle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BoardItem, Look } from '../board/item';
import { Lifted } from '../board/lifted';
import { ARRIVES, SideButton, StepHeading } from '../board/parts';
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
  return isSlow ? <span className={cn('block text-[13.5px] text-muted-foreground', ARRIVES)}>This can take several minutes. Answer if your computer asks for permission.</span> : null;
}

/** How the app ended, in the place of its picture, which is on its way back to the board. */
function Ended({ isGood }: { isGood: boolean }) {
  const Icon = isGood ? Check : X;
  return (
    <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center">
      <span className={cn('flex h-7 w-7 animate-tick items-center justify-center rounded-full motion-reduce:animate-none', isGood ? 'bg-tone-solid text-white' : 'bg-warning text-black')}><Icon className="h-[18px] w-[18px]" strokeWidth={3} /></span>
    </span>
  );
}

/** What happens now: the app at work, the one that just ended, or what the engine does when it is about none. */
export function NowCard({ busy: atWork, last, text = 'Working' }: { busy?: RunRow; last?: RunRow; text?: string }) {
  const app = atWork ?? last;
  return (
    <div role="status" className={cn('mx-auto mt-3 flex min-h-[66px] w-full max-w-[420px] items-center gap-3.5 rounded-2xl border border-border bg-card px-3.5 py-2 lg:mt-5', ARRIVES)}>
      {app && <span className="relative z-20 h-11 w-11 shrink-0">{atWork ? <Lifted key={atWork.key} app={atWork} size={44} /> : <Ended key={app.key} isGood={app.state === 'done'} />}</span>}
      {/* Another app, or another word about it, comes as something new. */}
      <span key={app ? `${app.key} ${app.state}` : text} className={cn('min-w-0 flex-1 break-words leading-snug', ARRIVES)}>
        {app && <span className="block text-[15px] font-semibold">{app.name}</span>}
        <span className="block text-[13.5px] text-muted-foreground">{app?.word ?? text}</span>
        {atWork && <SlowNote key={atWork.key} />}
      </span>
      <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-tone motion-reduce:animate-none" aria-hidden="true" />
    </div>
  );
}

/** What the engine says, line by line, for a person who asks for it. */
export function Steps({ open, onOpen, children }: { open: boolean; onOpen: (open: boolean) => void; children: ReactNode }) {
  return (
    <>
      {open && <div className={cn('mx-auto mt-2.5 h-[132px] w-full max-w-[720px] overflow-y-auto border-y border-border text-[13.5px] lg:h-[208px]', ARRIVES)} tabIndex={0} role="region" aria-label="Steps">{children}</div>}
      <div className="mt-4 flex justify-center lg:mt-6"><SideButton aria-expanded={open} onClick={() => onOpen(!open)}>{open ? 'Hide the steps' : 'Show the steps'}</SideButton></div>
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
