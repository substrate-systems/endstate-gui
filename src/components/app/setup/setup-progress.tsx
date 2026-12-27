import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { Look } from '../board/item';
import { fitIcons } from '../board/fit';
import { SideButton, StepHeading } from '../board/parts';
import { Picture } from '../board/picture';
import { Column, useRoom } from '../board/room';
import { appCount } from './rows';

export type RunState = 'waiting' | 'busy' | 'done' | 'failed' | 'skipped';

/** One app in a run. The state comes from the events of the engine. */
export interface RunRow {
  key: string;
  name: string;
  icon?: string;
  state: RunState;
  /** What happens to it now, or why it failed. */
  word?: string;
}

const STATES: Record<RunState, { look: Look; words: string }> = {
  waiting: { look: 'out', words: 'waiting' },
  busy: { look: 'busy', words: 'at work' },
  done: { look: 'done', words: 'done' },
  failed: { look: 'bad', words: 'failed' },
  skipped: { look: 'out', words: 'not installed' },
};

function Tiles({ rows }: { rows: RunRow[] }) {
  const { width, height, small } = useRoom();
  // The marks stand out over the corner of a tile, so the tiles need more space between them.
  const { size, gap, scrollHeight } = fitIcons(rows.length, width - 60, Math.min(height, small ? 260 : 340) - 48, small);
  const list = useRef<HTMLUListElement>(null);
  const busy = rows.find(({ state }) => state === 'busy')?.key;
  // With many apps the one at work can be below the edge. Only the frame moves, never the page.
  useLayoutEffect(() => {
    const frame = list.current;
    const tile = frame?.querySelector<HTMLElement>('[data-state=busy]');
    if (!frame || !tile) return;
    const by = tile.getBoundingClientRect().bottom - frame.getBoundingClientRect().bottom;
    if (by > 0 || tile.getBoundingClientRect().top < frame.getBoundingClientRect().top) frame.scrollTop += by + frame.clientHeight / 2;
  }, [busy]);
  return (
    <ul
      ref={list}
      aria-label="Apps"
      // A list that scrolls has to be reachable without a mouse.
      tabIndex={scrollHeight ? 0 : undefined}
      className="mx-auto flex w-fit max-w-full flex-wrap justify-center overflow-y-auto rounded-[20px] border-2 border-tone/30 bg-tone/[0.045] px-6 py-5 outline-none focus-visible:ring-2 focus-visible:ring-foreground lg:rounded-[26px]"
      style={{ gap: Math.max(gap, 8), maxHeight: height }}
    >
      {rows.map((row) => <li key={row.key} aria-label={`${row.name}, ${STATES[row.state].words}`} data-state={row.state}><Picture item={{ name: row.name, icon: row.icon, look: STATES[row.state].look }} size={Math.min(size, 64)} /></li>)}
    </ul>
  );
}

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

interface SetupProgressProps {
  title: string;
  rows: RunRow[];
  /** What happens when no app is at work, for example "Getting ready". */
  now?: { text: string };
  /** What the engine says, line by line. */
  steps?: ReactNode;
  children?: ReactNode;
}

/** How far a run is. Every number and state is what the engine said, and nothing is guessed. */
export function SetupProgress({ title, rows, now, steps, children }: SetupProgressProps) {
  const [open, setOpen] = useState(false);
  const finished = rows.filter(({ state }) => state !== 'waiting' && state !== 'busy').length;
  const busy = rows.find(({ state }) => state === 'busy');
  return (
    <Column aria-busy="true">
      <StepHeading step="working" sub={rows.length > 0 ? <span className="tabular-nums">{finished} of {appCount(rows.length)}</span> : undefined}>{title}</StepHeading>
      {rows.length > 0 && <div data-tray className="mt-4 lg:mt-8"><Tiles rows={rows} /></div>}
      <div role="status" className="mx-auto mt-3 flex min-h-[62px] w-full max-w-[420px] items-center gap-3.5 rounded-2xl border border-border bg-card px-4 py-2 lg:mt-5">
        {busy && <Picture item={{ name: busy.name, icon: busy.icon, look: 'plain' }} size={40} />}
        <span className="min-w-0 flex-1 break-words leading-snug">
          {busy && <span className="block text-[15px] font-semibold">{busy.name}</span>}
          <span className="block text-[13.5px] text-muted-foreground">{busy?.word ?? now?.text ?? 'Working'}</span>
          {busy && <SlowNote key={busy.key} />}
        </span>
        <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-tone motion-reduce:animate-none" aria-hidden="true" />
      </div>
      {children}
      {steps && (
        <>
          <div className="mt-4 flex justify-center lg:mt-6"><SideButton aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the steps' : 'Show the steps'}</SideButton></div>
          {open && <div className="mx-auto mt-3 max-h-56 max-w-[640px] overflow-y-auto rounded-2xl border border-border px-4 py-3 text-[13px]" tabIndex={0} role="region" aria-label="Steps">{steps}</div>}
        </>
      )}
    </Column>
  );
}
