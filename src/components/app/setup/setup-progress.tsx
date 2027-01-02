import { useEffect, useState, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BoardItem, Look } from '../board/item';
import { Lifted } from '../board/lifted';
import { ARRIVES, SideButton, StepHeading } from '../board/parts';
import { Column } from '../board/room';
import { WorkCard } from '../board/work-card';
import { clock } from '@/lib/manage-model';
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
  /** When the engine began with it. */
  since?: number;
  /** The computer had it when the run came to it. */
  wasHere?: boolean;
  /** Its installer can show a window that waits for the person. */
  hasWindow?: boolean;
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

const SLOW_AFTER_MS = 5 * 60_000;
/** The engine gives no progress of a download, so a long install looks like one that stopped. The card then says since when it goes on. */
function WhatHappens({ row: { word, since, hasWindow }, isApp = true }: { row: Pick<RunRow, 'word' | 'since' | 'hasWindow'>; isApp?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === undefined) return;
    const timer = globalThis.setTimeout(() => setNow(Date.now()), Math.max(0, since + SLOW_AFTER_MS - Date.now()));
    return () => globalThis.clearTimeout(timer);
  }, [since]);
  if (since === undefined || now - since < SLOW_AFTER_MS) return word;
  return `Still installing, since ${clock(new Date(since).toISOString(), new Date(now))}. ${hasWindow ? 'If its installer shows a window, answer it there' : `A large ${isApp ? 'app' : 'one'} can take long`}`;
}

/** How the app ended, in the place of its picture, which is on its way back to the board. */
function Ended({ isGood }: { isGood: boolean }) {
  const Icon = isGood ? Check : X;
  return (
    <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center">
      <span className={cn('flex h-7 w-7 animate-tick items-center justify-center rounded-full motion-reduce:animate-none', isGood ? 'bg-tone-solid text-white' : 'bg-warning text-background')}><Icon className="h-[18px] w-[18px]" strokeWidth={3} /></span>
    </span>
  );
}

/** What happens now: the app at work, the one that just ended, or what the engine does when it is about none. */
export function NowCard({ busy: atWork, last, name, picture, text = 'Working', since }: { busy?: RunRow; last?: RunRow; /** What the work is, when it is about no single app. */ name?: ReactNode; picture?: ReactNode; text?: string; /** When that began. */ since?: number }) {
  const app = atWork ?? last;
  return (
    <WorkCard
      picture={app ? (atWork ? <Lifted key={atWork.key} app={atWork} size={44} /> : <Ended key={app.key} isGood={app.state === 'done'} />) : picture}
      name={app?.name ?? name}
      says={atWork?.word ? <WhatHappens key={atWork.key} row={atWork} /> : app ? app.word ?? text : <WhatHappens key={since} row={{ word: text, since }} isApp={false} />}
      // Another app, or another word about it, comes as something new.
      turn={app ? `${app.key} ${app.state}` : text}
    />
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
