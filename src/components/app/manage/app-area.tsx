/**
 * The apps as icons or as a list. Both are one stop for the Tab key: the arrow keys move between the apps.
 */

import { memo, useMemo } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { appKey } from '@/lib/answer-shape';
import type { AppRow } from '@/lib/manage-known';
import { groupTitle, rowNote, spokenRow, type RowGroup } from '@/lib/manage-model';
import { cn } from '@/lib/utils';
import { useDrawn, useRoom } from '../board/room';
import { AppArea, useTray } from '../board/tray';
import { AppIcon, RUN_NOTE, type RunState } from './app-icon';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background';

interface TileProps {
  row: AppRow;
  stop: boolean;
  chosen: boolean;
  /** Another app is open, or this one is not in the group or the search. */
  dim: boolean;
  size: number;
  /** Whether the name stands below the icon, and how wide it may be. */
  label?: number;
  run?: RunState;
  /** Whether the person picked the app, while they pick apps. Absent at all other times. */
  picked?: boolean;
  /** The app is one of the last look, and this one has not named it. */
  waits?: boolean;
  /** There is nothing to press yet. */
  still?: boolean;
  onOpen: (key: string) => void;
}

/** What a press on an app does, for a screen reader: it opens its card, or it picks the app. */
function press({ row, run, picked }: Pick<TileProps, 'row' | 'run' | 'picked'>) {
  if (picked !== undefined) return { 'aria-label': row.name, 'aria-pressed': picked };
  return { 'aria-label': run ? `${row.name}, ${RUN_NOTE[run].toLowerCase()}` : spokenRow(row), 'aria-haspopup': 'dialog' as const };
}

const IconTile = memo(function IconTile({ row, stop, chosen, dim, size, label, run, picked, waits, still, x, y, onOpen }: TileProps & { x: number; y: number }) {
  return (
    // eslint-disable-next-line react/forbid-elements -- one tile of a grid of app icons with its own arrow keys; no primitive has this shape
    <button
      type="button"
      data-app={row.key}
      data-tip={label ? undefined : row.name}
      {...(still ? { 'aria-label': row.name } : press({ row, run, picked }))}
      tabIndex={stop ? 0 : -1}
      disabled={still || (dim && !chosen)}
      onClick={() => onOpen(row.key)}
      className={cn(
        'group/tile absolute left-0 top-0 flex origin-top-left flex-col items-center rounded-[24%] transition-opacity duration-touch motion-reduce:transition-none',
        FOCUS,
        label ? 'rounded-2xl' : 'hover:z-10',
        dim && !chosen && 'opacity-20',
        chosen && 'z-10',
      )}
      style={{ width: label ?? size, transform: `translate(${x}px, ${y}px)` }}
    >
      <span className={cn('block transition-transform duration-touch motion-reduce:transition-none', !label && !still && 'group-hover/tile:scale-[1.14] motion-reduce:group-hover/tile:scale-100')}>
        <AppIcon row={row} size={size} marks={!still} chosen={chosen} run={run} picked={picked} waits={waits} />
      </span>
      {label && <span className="mt-3 line-clamp-2 w-full break-words text-center text-[13px] font-medium leading-tight">{row.name}</span>}
    </button>
  );
});

const RING = 'absolute left-1/2 top-0.5 ml-3.5 flex h-7 w-7 items-center justify-center rounded-full';

const ListCell = memo(function ListCell({ row, stop, chosen, dim, run, picked, onOpen, onPick }: Omit<TileProps, 'size' | 'label'> & { /** Begins to pick apps, with this one. */ onPick?: (key: string) => void }) {
  const ring = <span className={cn('flex h-6 w-6 items-center justify-center rounded-full border-2', picked ? 'border-background bg-tone-solid text-white' : 'border-muted-foreground bg-background')}>{picked && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />}</span>;
  return (
    <div className="relative min-w-0">
      {/* eslint-disable-next-line react/forbid-elements -- one cell of the app list with its own arrow keys; no primitive has this shape */}
      <button
        type="button"
        data-app={row.key}
        data-tip={row.name}
        {...press({ row, run, picked })}
        tabIndex={stop ? 0 : -1}
        disabled={dim}
        onClick={() => onOpen(row.key)}
        className={cn('flex h-full w-full min-w-0 flex-col items-center rounded-2xl px-1.5 pb-2.5 pt-3 transition-colors hover:bg-foreground/[0.06]', FOCUS, chosen && 'bg-foreground/10', dim && 'opacity-25')}
      >
        <AppIcon row={row} size={56} run={run} picked={picked} ticks={false} />
        <span className="mt-3 line-clamp-2 w-full break-words text-center text-[13px] font-medium leading-tight">{row.name}</span>
        <span className="mt-1 min-h-[16px] w-full text-center text-[12.5px] leading-tight text-muted-foreground">{run ? RUN_NOTE[run] : rowNote(row)}</span>
      </button>
      {picked !== undefined && <span data-mark={picked ? 'picked' : 'not-picked'} aria-hidden="true" className={cn(RING, 'pointer-events-none')}>{ring}</span>}
      {onPick && (
        // eslint-disable-next-line react/forbid-elements -- a round tick on the corner of an icon; the Checkbox primitive is a square control of its own
        <button type="button" data-tick={row.key} aria-label={`Pick ${row.name}`} tabIndex={stop ? 0 : -1} onClick={() => onPick(row.key)} className={cn(RING, FOCUS)}>{ring}</button>
      )}
    </div>
  );
});

/** While a person picks apps: the ones that they can pick, and the ones that they picked. */
export interface Picking {
  from: ReadonlySet<string>;
  picked: ReadonlySet<string>;
}

interface TileModes {
  picking: Picking | null;
  /** How far each app of a run is. Null without a run. */
  run: ReadonlyMap<string, RunState> | null;
}

const modeOf = (row: AppRow, { picking, run }: TileModes, key = appKey(row)) => ({
  run: run?.get(key),
  picked: picking?.from.has(key) ? picking.picked.has(key) : undefined,
  // The other apps cannot be pressed while a person picks.
  out: picking !== null && !picking.from.has(key),
});

interface AppsProps extends TileModes {
  rows: AppRow[];
  shown: AppRow[];
  openKey: string | null;
  onOpen: (key: string) => void;
  /** While the look goes on: how many apps have a place, and which ones the engine has not named. */
  coming?: { slots: number; waits: ReadonlySet<string> };
}

export function AppIcons(props: AppsProps) {
  return useDrawn(<Icons {...props} />, <Icons {...props} rows={[]} />);
}

function Icons({ rows, shown, openKey, onOpen, coming, ...modes }: AppsProps) {
  const names = useMemo(() => rows.map(({ name }) => name), [rows]);
  const looks = rows.map((row) => (coming?.waits.has(row.key) ? 'wait' : 'plain'));
  const { size, keys, area, places, label, box, frame, motion } = useTray({ names, looks, slots: coming?.slots });
  const reachable = shown.filter((row) => !modeOf(row, modes).out);
  const inReach = new Set(reachable.map((row) => row.key));
  return (
    <AppArea reachable={reachable} openKey={openKey} shown={inReach.size < rows.length ? inReach : null} still={!!coming} {...frame}>
      {({ stop }) => (
        <div ref={area} className="relative mx-auto" style={box}>
          {rows.map((row, i) => {
            const { run, picked } = modeOf(row, modes);
            return (
              <IconTile
                key={keys[i]}
                row={row}
                size={size}
                label={label}
                x={places[i].x}
                y={places[i].y}
                stop={row.key === stop}
                chosen={row.key === openKey}
                dim={openKey !== null || !inReach.has(row.key)}
                run={run}
                picked={picked}
                waits={coming?.waits.has(row.key)}
                still={!!coming}
                onOpen={onOpen}
              />
            );
          })}
          {motion}
        </div>
      )}
    </AppArea>
  );
}

interface ListProps extends TileModes {
  groups: RowGroup[];
  openKey: string | null;
  onOpen: (key: string) => void;
  /** Begins to pick apps, with this one. Absent while nobody can. */
  onPick?: (key: string) => void;
  onUpdateAll?: () => void;
}

export function AppList({ groups, openKey, onOpen, onPick, onUpdateAll, ...modes }: ListProps) {
  const { height } = useRoom();
  return (
    <AppArea reachable={groups.flatMap((group) => group.rows).filter((row) => !modeOf(row, modes).out)} openKey={openKey} atMost={height - 4}>
      {({ stop }) => (
        <div className="space-y-4 px-3 py-4 lg:px-[18px]">
          {groups.map((group) => (
            <section key={group.id} aria-label={groupTitle(group)}>
              <div className="mb-1 flex min-h-8 items-center justify-between gap-3 px-1.5">
                <h2 className="text-[15px] font-semibold tabular-nums">{groupTitle(group)}</h2>
                {group.id === 'updates' && onUpdateAll && <Button variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={onUpdateAll}>Update all</Button>}
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1.5">
                {group.rows.map((row) => {
                  const { run, picked, out } = modeOf(row, modes);
                  return <ListCell key={row.key} row={row} stop={row.key === stop} chosen={row.key === openKey} dim={out} run={run} picked={picked} onOpen={onOpen} onPick={row.update.kind === 'available' ? onPick : undefined} />;
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </AppArea>
  );
}
