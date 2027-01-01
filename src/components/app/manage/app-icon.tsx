import { memo } from 'react';
import { ArrowUp, Check, Hand, RotateCw } from 'lucide-react';
import { hasChanged, isUnchecked, type AppRow } from '@/lib/manage-known';
import { cn } from '@/lib/utils';
import { Face } from '../board/face';
import { CHOSEN, Ring, SLOWLY } from '../board/picture';

/**
 * Where an app is in an update. Before it: `asks`, `free` and `left` as it is. In it: `done` says nothing about a
 * restart, and `unsure` is a word of the engine that this app does not know. After it: `restart`, `present`,
 * `not_started`, and `unclear` when nobody can say what became of the app.
 */
export type RunState = 'asks' | 'free' | 'left' | 'waits' | 'updating' | 'done' | 'stays' | 'unsure' | 'restart' | 'present' | 'not_started' | 'unclear';

export const RUN_NOTE: Record<RunState, string> = {
  asks: 'Can ask for your yes', free: 'Does not ask', left: 'Stays as it is',
  waits: 'Waits', updating: 'Updating', done: 'Done', stays: 'Not updated', unsure: 'No result yet',
  restart: 'Needed a restart', present: 'Up to date already', not_started: 'Not started', unclear: 'Not known',
};

const RUN_MARK: Partial<Record<RunState, typeof Check>> = { waits: ArrowUp, not_started: ArrowUp, done: Check, restart: RotateCw };
/** Something about the app needs the person. */
// nosemgrep: ep-word-set-hint-js -- states of this screen, typed as RunState, not free text
const NEEDS_YOU: ReadonlyArray<RunState | undefined> = ['left', 'stays', 'unclear'];
const AMBER = 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--warning))]';
const TONE = 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--phase-manage))]';

/** The same as after a setup: the person has to do something. */
const RESTART = 'bg-warning text-background';

/** The marks of one answer come one after the other, see `tile-motion.tsx`. */
const COMES = 'animate-mark motion-reduce:animate-none';

/** The small mark in the corner, which says more than the ring around the icon. */
function Mark({ row, size, run }: { row: AppRow; size: number; run?: RunState }) {
  const mark = Math.max(14, Math.min(22, Math.round(size * 0.36)));
  const box = cn(COMES, 'absolute flex items-center justify-center rounded-full ring-2 ring-background');
  const style = { width: mark, height: mark, right: -mark * 0.25, bottom: -mark * 0.25 };
  const drawn = { width: mark * 0.68, height: mark * 0.68 };
  const dot = <span className={cn(box, 'bg-manage-solid')} style={style}><span className="h-[34%] w-[34%] rounded-full bg-white" /></span>;
  if (run === 'asks') return dot;
  if (run) {
    const Drawn = RUN_MARK[run];
    return Drawn ? <span data-mark={run} className={cn(box, run === 'restart' ? RESTART : 'bg-manage-solid text-white')} style={style}><Drawn style={drawn} strokeWidth={3.2} /></span> : null;
  }
  switch (true) {
    case row.update.kind === 'available':
      return <span className={cn(box, 'bg-manage-solid text-white')} style={style}><ArrowUp style={drawn} strokeWidth={3.2} /></span>;
    case row.update.kind === 'restart':
      return <span className={cn(box, RESTART)} style={style}><RotateCw style={drawn} strokeWidth={3} /></span>;
    case row.update.kind === 'cannot_start':
      return <span className={cn(box, 'border-2 border-manage bg-background text-manage')} style={style}><ArrowUp style={drawn} strokeWidth={3.2} /></span>;
    case hasChanged(row):
      return dot;
    case row.update.kind === 'held':
      return <span className={cn(box, 'border-[2.5px] border-manage bg-background')} style={style} />;
    case row.manual:
      return <span className={cn(box, 'bg-secondary text-foreground')} style={style}><Hand style={drawn} strokeWidth={2.4} /></span>;
    default:
      return null;
  }
}

/** A restart that may be over leaves the app its other marks. */
function Restart({ size }: { size: number }) {
  const mark = Math.max(13, Math.min(20, Math.round(size * 0.32)));
  return (
    <span
      data-mark="restart"
      className={cn(COMES, 'absolute flex items-center justify-center rounded-full ring-2 ring-background', RESTART)}
      style={{ width: mark, height: mark, left: -mark * 0.25, bottom: -mark * 0.25 }}
    >
      <RotateCw style={{ width: mark * 0.68, height: mark * 0.68 }} strokeWidth={3} />
    </span>
  );
}

/** "Not checked" can come on top of another mark, so it has a corner of its own. */
function NotChecked({ size }: { size: number }) {
  const mark = Math.max(13, Math.min(18, Math.round(size * 0.3)));
  return (
    <span
      data-mark="unchecked"
      className={cn(COMES, 'absolute flex items-center justify-center rounded-full border border-muted-foreground bg-background font-bold leading-none text-muted-foreground')}
      style={{ width: mark, height: mark, right: -mark * 0.25, top: -mark * 0.25, fontSize: mark * 0.72 }}
    >
      ?
    </span>
  );
}

/** The tick of an app that the person picked. */
function Tick({ size }: { size: number }) {
  const mark = Math.max(14, Math.min(22, Math.round(size * 0.36)));
  return (
    <span
      data-mark="picked"
      className="absolute flex items-center justify-center rounded-full bg-tone-solid text-white ring-2 ring-background"
      style={{ width: mark, height: mark, right: -mark * 0.25, bottom: -mark * 0.25 }}
    >
      <Check style={{ width: mark * 0.68, height: mark * 0.68 }} strokeWidth={3.4} />
    </span>
  );
}

interface AppIconProps {
  row: AppRow;
  size: number;
  marks?: boolean;
  chosen?: boolean;
  /** The app is in a run. Its marks then say how far it is, and nothing else. */
  run?: RunState;
  /** The app has no part in what happens now. */
  out?: boolean;
  /** Whether the person picked the app. Absent when they cannot. */
  picked?: boolean;
  /** Whether the icon shows the tick of a picked app. */
  ticks?: boolean;
  /** Words below the icon say what a mark in its corner says. */
  noted?: boolean;
  /** Nobody answered about any app, so a mark on each of them says nothing. */
  unasked?: boolean;
  /** Endstate found the app before, and the engine has not named it in this look. */
  waits?: boolean;
}

/** An app's icon with its marks. The marks have words in the name of the button around it, so all of this is hidden. */
export const AppIcon = memo(function AppIcon({ row, size, marks = true, chosen = false, run, out, picked, ticks = true, noted, unasked, waits }: AppIconProps) {
  const gone = row.change === 'gone';
  return (
    <span aria-hidden="true" className="relative block shrink-0" style={{ width: size, height: size }}>
      <span
        className={cn(
          'block h-full w-full overflow-hidden rounded-[24%]',
          SLOWLY,
          waits && 'opacity-[.28]',
          out && 'opacity-30 saturate-[.3]',
          gone && 'opacity-40 grayscale',
        )}
      >
        <Face name={row.name} icon={row.icon} size={size} />
      </span>
      {/* On the board, one ring goes from app to app with the update, see `tile-motion.tsx`. In the list each app has its own. */}
      {chosen || picked ? <Ring shadow={CHOSEN} /> : NEEDS_YOU.includes(run) ? <Ring shadow={AMBER} /> : (run ? noted && run === 'updating' : marks && !out && hasChanged(row) && !gone) && <Ring shadow={TONE} />}
      {marks && gone && <span className="absolute -inset-[3px] rounded-[26%] border-2 border-dashed border-manage" />}
      {marks && !noted && !out && !picked && <Mark row={row} size={size} run={run} />}
      {marks && !noted && !out && !run && row.restart === 'maybe' && <Restart size={size} />}
      {marks && !noted && !unasked && picked === undefined && !out && !run && isUnchecked(row) && <NotChecked size={size} />}
      {picked && ticks && <Tick size={size} />}
    </span>
  );
});
