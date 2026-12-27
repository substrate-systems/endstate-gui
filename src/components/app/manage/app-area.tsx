/**
 * The apps as icons or as a list. Both are one stop for the Tab key: the arrow keys move between the apps.
 */

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { appKey } from '@/lib/answer-shape';
import type { AppRow } from '@/lib/manage-known';
import { groupTitle, rowNote, spokenRow, type RowGroup } from '@/lib/manage-model';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { AppIcon, RUN_NOTE, type RunState } from './app-icon';
import { fitIcons } from './fit';
import { MoreBelow, useMoreBelow } from './more-below';
import { nextApp } from './move-between-apps';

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
  onOpen: (key: string) => void;
}

/** What a press on an app does, for a screen reader: it opens its card, or it picks the app. */
function press({ row, run, picked }: Pick<TileProps, 'row' | 'run' | 'picked'>) {
  if (picked !== undefined) return { 'aria-label': row.name, 'aria-pressed': picked };
  return { 'aria-label': run ? `${row.name}, ${RUN_NOTE[run].toLowerCase()}` : spokenRow(row), 'aria-haspopup': 'dialog' as const };
}

const IconTile = memo(function IconTile({ row, stop, chosen, dim, size, label, run, picked, onOpen }: TileProps) {
  return (
    // eslint-disable-next-line react/forbid-elements -- one tile of a grid of app icons with its own arrow keys; no primitive has this shape
    <button
      type="button"
      data-app={row.key}
      data-tip={label ? undefined : row.name}
      {...press({ row, run, picked })}
      tabIndex={stop ? 0 : -1}
      disabled={dim && !chosen}
      onClick={() => onOpen(row.key)}
      className={cn(
        'relative flex flex-col items-center rounded-[24%] transition duration-150 motion-reduce:transition-none',
        FOCUS,
        label ? 'rounded-2xl' : 'hover:z-10 hover:scale-[1.14] motion-reduce:hover:scale-100',
        dim && !chosen && 'opacity-20',
        chosen && 'z-10',
      )}
      style={label ? { width: label } : undefined}
    >
      <AppIcon row={row} size={size} chosen={chosen} run={run} picked={picked} />
      {label && <span className="mt-3 line-clamp-2 w-full break-words text-center text-[13px] font-medium leading-tight">{row.name}</span>}
    </button>
  );
});

const ListCell = memo(function ListCell({ row, stop, chosen, dim, run, picked, onOpen }: Omit<TileProps, 'size' | 'label'>) {
  return (
    // eslint-disable-next-line react/forbid-elements -- one cell of the app list with its own arrow keys; no primitive has this shape
    <button
      type="button"
      data-app={row.key}
      data-tip={row.name}
      {...press({ row, run, picked })}
      tabIndex={stop ? 0 : -1}
      disabled={dim}
      onClick={() => onOpen(row.key)}
      className={cn('flex min-w-0 flex-col items-center rounded-2xl px-1.5 pb-2.5 pt-3 transition-colors hover:bg-foreground/[0.06]', FOCUS, chosen && 'bg-foreground/10', dim && 'opacity-25')}
    >
      <AppIcon row={row} size={56} run={run} picked={picked} />
      <span className="mt-3 line-clamp-2 w-full break-words text-center text-[13px] font-medium leading-tight">{row.name}</span>
      <span className="mt-1 min-h-[16px] w-full text-center text-[12.5px] leading-tight text-muted-foreground">{run ? RUN_NOTE[run] : rowNote(row)}</span>
    </button>
  );
});

/** The name of the app under the pointer or with the focus. The button has it as its name already. */
function NameTip({ area }: { area: HTMLElement | null }) {
  const [tip, setTip] = useState<{ name: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!area) return;
    const show = (event: Event) => {
      const tile = (event.target as HTMLElement).closest<HTMLElement>('[data-tip]');
      if (!tile) return setTip(null);
      const rect = tile.getBoundingClientRect();
      setTip({ name: tile.dataset.tip!, x: rect.left + rect.width / 2, y: rect.top });
    };
    const hide = () => setTip(null);
    area.addEventListener('mouseover', show);
    area.addEventListener('focusin', show);
    for (const event of ['mouseleave', 'focusout', 'scroll', 'click'] as const) area.addEventListener(event, hide);
    return () => {
      area.removeEventListener('mouseover', show);
      area.removeEventListener('focusin', show);
      for (const event of ['mouseleave', 'focusout', 'scroll', 'click'] as const) area.removeEventListener(event, hide);
    };
  }, [area]);
  if (!tip) return null;
  const half = 130;
  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-40 flex -translate-x-1/2 -translate-y-full justify-center"
      style={{ left: Math.max(half + 8, Math.min(tip.x, window.innerWidth - half - 8)), top: tip.y - 10, width: half * 2 }}
    >
      <span className="max-w-full break-words rounded-lg border border-border bg-popover px-2.5 py-1 text-center text-[13px] font-medium text-popover-foreground shadow-lg">{tip.name}</span>
    </div>,
    document.body,
  );
}

interface AreaProps {
  /** The apps in reading order that a person can reach now. */
  reachable: AppRow[];
  openKey: string | null;
  className?: string;
  scrollHeight?: number | null;
  /** The area is as high as its frame, and not as its apps. */
  fill?: boolean;
  children: (props: { stop: string | undefined }) => ReactNode;
}

/** The frame with the arrow keys, the names on hover and the button "More below". */
function Area({ reachable, openKey, className, scrollHeight, fill, children }: AreaProps) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const stop = reachable.some((row) => row.key === at) ? at! : reachable[0]?.key;

  const tiles = useCallback(
    () => Array.from(scroller?.querySelectorAll<HTMLButtonElement>('[data-app]:not(:disabled)') ?? []),
    [scroller],
  );

  const { more, measure } = useMoreBelow(scroller);

  // New updates move the apps, and a browser drops the focus of an element that moves.
  const focused = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!focused.current || openKey || document.activeElement !== document.body) return;
    tiles().find((tile) => tile.dataset.app === focused.current)?.focus();
  }, [reachable, openKey, tiles]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const all = tiles();
    const from = all.indexOf(document.activeElement as HTMLButtonElement);
    if (from < 0) return;
    const to = nextApp(all.map((tile) => tile.getBoundingClientRect()), from, event.key);
    if (to === null) return;
    event.preventDefault();
    all[to].focus();
  };

  const showMore = () => {
    if (!scroller) return;
    const edge = scroller.getBoundingClientRect().bottom;
    // The first app that is not wholly in sight. It is the next stop of the Tab key.
    const next = tiles().find((tile) => tile.getBoundingClientRect().bottom > edge);
    if (!next) return;
    setAt(next.dataset.app!);
    const by = next.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24;
    const last = scroller.scrollTop + by + scroller.clientHeight >= scroller.scrollHeight - 8;
    scroller.scrollBy({ top: by, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    // The button goes away at the end, so the focus moves on to the apps.
    if (last) next.focus({ preventScroll: true });
  };

  return (
    <div className={cn('relative w-full overflow-hidden rounded-[20px] border-2 border-manage/30 bg-manage/[0.045] lg:rounded-[26px]', className)}>
      <div
        ref={setScroller}
        role="group"
        aria-label="Apps"
        onKeyDown={onKeyDown}
        onScroll={measure}
        onFocus={(event) => {
          const key = (event.target as HTMLElement).dataset.app ?? null;
          focused.current = key;
          if (key) setAt(key);
        }}
        // Blur to nothing is what a moved element does. Blur to another control is the person.
        onBlur={(event) => { if (event.relatedTarget) focused.current = null; }}
        className={cn('overflow-x-hidden', fill ? 'absolute inset-0 overflow-y-auto' : scrollHeight ? 'overflow-y-auto' : 'overflow-hidden')}
        style={scrollHeight ? { height: scrollHeight } : undefined}
      >
        {children({ stop })}
      </div>
      <NameTip area={scroller} />
      {more && <MoreBelow onClick={showMore} />}
    </div>
  );
}

/** Whether the window is small, as in the accepted design for 800 by 600. The same width as `lg:`. */
function useRoom(taken: number): { width: number; height: number; small: boolean } {
  const read = () => {
    const small = window.innerWidth < 1024;
    // What the bar, the heading, the search and the counts need is the same at each size of the window.
    return { small, width: Math.min(small ? 700 : 880, window.innerWidth - 110), height: Math.max(170, window.innerHeight - (small ? 394 : 466)) };
  };
  const [room, setRoom] = useState(read);
  useEffect(() => {
    const onResize = () => setRoom(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return { ...room, height: Math.max(150, room.height - taken) };
}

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
  /** The height of other lines on the screen, such as a warning. */
  taken: number;
  rows: AppRow[];
  shown: AppRow[];
  openKey: string | null;
  onOpen: (key: string) => void;
}

export function AppIcons({ taken, rows, shown, openKey, onOpen, ...modes }: AppsProps) {
  const { width, height, small } = useRoom(taken);
  const reachable = shown.filter((row) => !modeOf(row, modes).out);
  const inReach = new Set(reachable.map((row) => row.key));
  const labelled = !small && rows.length <= 16;
  const fit = labelled ? { size: 72, gap: 8, columns: 8, scrollHeight: null } : fitIcons(rows.length, width, height, small);
  return (
    <Area reachable={reachable} openKey={openKey} scrollHeight={fit.scrollHeight ? fit.scrollHeight + 22 : null} className={small ? 'mx-auto max-w-[704px]' : undefined}>
      {({ stop }) => (
        <div
          className="mx-auto flex flex-wrap justify-center px-1 py-4 lg:py-[22px]"
          style={{ gap: labelled ? '24px 8px' : fit.gap, maxWidth: labelled ? width + 20 : fit.columns * (fit.size + fit.gap) - fit.gap + 9 }}
        >
          {rows.map((row) => {
            const { run, picked } = modeOf(row, modes);
            return (
              <IconTile
                key={row.key}
                row={row}
                size={fit.size}
                label={labelled ? 104 : undefined}
                stop={row.key === stop}
                chosen={row.key === openKey}
                dim={openKey !== null || !inReach.has(row.key)}
                run={run}
                picked={picked}
                onOpen={onOpen}
              />
            );
          })}
        </div>
      )}
    </Area>
  );
}

export function AppList({ groups, openKey, onOpen, ...modes }: { groups: RowGroup[]; openKey: string | null; onOpen: (key: string) => void } & TileModes) {
  return (
    <Area reachable={groups.flatMap((group) => group.rows).filter((row) => !modeOf(row, modes).out)} openKey={openKey} fill className="min-h-[250px] flex-1 basis-0">
      {({ stop }) => (
        <div className="space-y-4 px-3 py-4 lg:px-[18px]">
          {groups.map((group) => (
            <section key={group.id} aria-label={groupTitle(group)}>
              <h2 className="mb-1 px-1.5 text-[15px] font-semibold tabular-nums">{groupTitle(group)}</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1.5">
                {group.rows.map((row) => {
                  const { run, picked, out } = modeOf(row, modes);
                  return <ListCell key={row.key} row={row} stop={row.key === stop} chosen={row.key === openKey} dim={out} run={run} picked={picked} onOpen={onOpen} />;
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </Area>
  );
}

/** Stands where the apps will be, while the scan runs. */
export function AppsToCome() {
  return (
    <div aria-hidden="true" data-testid="manage-apps-to-come" className="mx-auto w-full max-w-[680px] rounded-[20px] border-2 border-manage/30 bg-manage/[0.045] px-6 py-6 lg:max-w-none lg:rounded-[26px]">
      <div className="mx-auto flex max-w-[640px] flex-wrap justify-center gap-3">
        {Array.from({ length: 36 }, (_, i) => (
          <span key={i} className="h-9 w-9 animate-pulse rounded-[24%] bg-foreground/[0.07] motion-reduce:animate-none" style={{ animationDelay: `${(i % 12) * 90}ms` }} />
        ))}
      </div>
    </div>
  );
}
