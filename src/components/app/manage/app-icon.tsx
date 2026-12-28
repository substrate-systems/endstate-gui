import { memo } from 'react';
import { ArrowUp, Check, Ellipsis, Hand, LoaderCircle, Minus, RotateCw } from 'lucide-react';
import { hasChanged, isUnchecked, type AppRow } from '@/lib/manage-known';
import { cn } from '@/lib/utils';
import { Face } from '../board/face';

/**
 * Where an app is in a run that updates apps. `done`: the result says whether it needed a restart.
 * `unsure`: the engine said a word about it that this app does not know.
 */
export type RunState = 'waits' | 'updating' | 'done' | 'stays' | 'unsure';

export const RUN_NOTE: Record<RunState, string> = { waits: 'Waits', updating: 'Updating', done: 'Done', stays: 'Not updated', unsure: 'No result yet' };

const RUN_MARK = { waits: Ellipsis, updating: LoaderCircle, done: Check, stays: Minus, unsure: Ellipsis };

/** The small mark in the corner, which says more than the ring around the icon. */
function Mark({ row, size, run }: { row: AppRow; size: number; run?: RunState }) {
  const mark = Math.max(14, Math.min(22, Math.round(size * 0.36)));
  const box = 'absolute flex items-center justify-center rounded-full ring-2 ring-background';
  const style = { width: mark, height: mark, right: -mark * 0.25, bottom: -mark * 0.25 };
  const drawn = { width: mark * 0.68, height: mark * 0.68 };
  if (run) {
    const Drawn = RUN_MARK[run];
    return (
      <span data-mark={run} className={cn(box, run === 'updating' || run === 'done' ? 'bg-manage-solid text-white' : 'bg-secondary text-foreground')} style={style}>
        <Drawn style={drawn} strokeWidth={3.2} className={run === 'updating' ? 'animate-spin motion-reduce:animate-none' : undefined} />
      </span>
    );
  }
  switch (true) {
    case row.update.kind === 'available':
      return <span className={cn(box, 'bg-manage-solid text-white')} style={style}><ArrowUp style={drawn} strokeWidth={3.2} /></span>;
    case row.update.kind === 'restart':
      return <span className={cn(box, 'bg-manage-solid text-white')} style={style}><RotateCw style={drawn} strokeWidth={3} /></span>;
    case row.update.kind === 'cannot_start':
      return <span className={cn(box, 'border-2 border-manage bg-background text-manage')} style={style}><ArrowUp style={drawn} strokeWidth={3.2} /></span>;
    case hasChanged(row):
      return <span className={cn(box, 'bg-manage-solid')} style={style}><span className="h-[34%] w-[34%] rounded-full bg-white" /></span>;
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
      className="absolute flex items-center justify-center rounded-full bg-manage-solid text-white ring-2 ring-background"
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
      className="absolute flex items-center justify-center rounded-full border border-muted-foreground bg-background font-bold leading-none text-muted-foreground"
      style={{ width: mark, height: mark, right: -mark * 0.25, top: -mark * 0.25, fontSize: mark * 0.72 }}
    >
      ?
    </span>
  );
}

/** The tick of an app that the person picked. */
function Tick({ size }: { size: number }) {
  const mark = Math.max(16, Math.min(24, Math.round(size * 0.4)));
  return (
    <span
      data-mark="picked"
      className="absolute flex items-center justify-center rounded-full bg-tone-solid text-white ring-2 ring-background"
      style={{ width: mark, height: mark, right: -mark * 0.25, top: -mark * 0.25 }}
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
  /** Whether the person picked the app. Absent when they cannot. */
  picked?: boolean;
  /** Whether the icon shows the tick of a picked app. */
  ticks?: boolean;
  /** Endstate found the app before, and the engine has not named it in this look. */
  waits?: boolean;
}

/** An app's icon with its marks. The marks have words in the name of the button around it, so all of this is hidden. */
export const AppIcon = memo(function AppIcon({ row, size, marks = true, chosen = false, run, picked, ticks = true, waits }: AppIconProps) {
  const gone = row.change === 'gone';
  return (
    <span aria-hidden="true" className="relative block shrink-0" style={{ width: size, height: size }}>
      <span
        className={cn(
          'block h-full w-full overflow-hidden rounded-[24%] transition duration-[450ms] ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none',
          waits && 'opacity-30 saturate-[.3]',
          gone && 'opacity-40 grayscale',
          (run ? run === 'waits' || run === 'updating' : marks && hasChanged(row) && !gone) && 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--phase-manage))]',
          (chosen || picked) && 'shadow-[0_0_0_3px_hsl(var(--background)),0_0_0_6px_hsl(var(--foreground))]',
        )}
      >
        <Face name={row.name} icon={row.icon} size={size} />
      </span>
      {marks && gone && <span className="absolute -inset-[3px] rounded-[26%] border-2 border-dashed border-manage" />}
      {marks && <Mark row={row} size={size} run={run} />}
      {marks && !run && row.restart === 'maybe' && <Restart size={size} />}
      {marks && picked === undefined && !run && isUnchecked(row) && <NotChecked size={size} />}
      {picked && ticks && <Tick size={size} />}
    </span>
  );
});
