/**
 * The apps as icons or as a list. Each is one stop of the Tab key: the arrow keys move between the apps.
 */

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Pill } from '@/components/ui/pill';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { fitIcons } from './fit';
import type { BoardGroup, BoardItem } from './item';
import { nextApp } from './move-between-apps';
import { Picture } from './picture';
import { placesOf, tileKeys, type TileShape } from './places';
import { edgeOf, useDrawn, useIsOldRoom, useRoom } from './room';
import { closeEdge, restOf, TileMotion } from './tile-motion';
import { useFrameMotion } from './frame-motion';

export const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background';

interface TileProps {
  item: BoardItem;
  stop: boolean;
  chosen: boolean;
  /** Not in the filter or the search, or another app is open. */
  dim: boolean;
  size: number;
  /** How wide the name below the icon may be. Without it, the name shows on hover and focus. */
  label?: number;
  x: number;
  y: number;
  /** The app only shows: a card has nothing to say yet. */
  still?: boolean;
  onOpen?: (key: string) => void;
}

/** Each event of the engine makes the items anew, and most of them say what they said before. */
const SAID = ['key', 'name', 'icon', 'letters', 'spoken', 'iconNote', 'look'] as const satisfies ReadonlyArray<keyof BoardItem>;
const saysTheSame = ({ item, ...is }: TileProps, { item: next, ...will }: TileProps): boolean => (
  SAID.every((word) => item[word] === next[word]) && (Object.keys(will) as Array<keyof typeof will>).every((prop) => is[prop] === will[prop])
);

const Tile = memo(function Tile({ item, stop, chosen, dim, size, label, x, y, still, onOpen }: TileProps) {
  return (
    // eslint-disable-next-line react/forbid-elements -- one tile of a grid of app icons with its own arrow keys; no primitive has this shape
    <button
      type="button"
      data-app={item.key}
      data-look={item.look}
      data-tip={label ? undefined : [item.name, item.iconNote].filter(Boolean).join(' · ')}
      aria-label={item.spoken}
      aria-haspopup={still || !onOpen ? undefined : 'dialog'}
      aria-disabled={(!still && !onOpen) || undefined}
      tabIndex={stop ? 0 : -1}
      disabled={still || (dim && !chosen)}
      onClick={onOpen && (() => onOpen(item.key))}
      className={cn(
        'group/tile absolute left-0 top-0 flex origin-top-left flex-col items-center rounded-[24%] transition-opacity duration-touch motion-reduce:transition-none',
        FOCUS,
        label ? 'rounded-2xl' : 'hover:z-10',
        dim && !chosen && 'opacity-20',
        (chosen || item.look === 'busy') && 'z-10',
      )}
      style={{ width: label ?? size, transform: `translate(${x}px, ${y}px)` }}
    >
      <span className={cn('block transition-transform duration-touch motion-reduce:transition-none', !label && !still && 'group-hover/tile:scale-[1.14] motion-reduce:group-hover/tile:scale-100')}>
        <Picture item={item} size={size} chosen={chosen} waits />
      </span>
      {label && <span className={cn('mt-3 line-clamp-2 w-full break-words text-center text-[13px] font-medium leading-tight', (item.look === 'out' || item.look === 'off' || item.look === 'gone') && 'text-muted-foreground')}>{item.name}</span>}
      {label && item.iconNote && <span data-icon-note className="mt-1 line-clamp-2 w-full text-center text-[12px] leading-tight text-muted-foreground [overflow-wrap:anywhere]">{item.iconNote}</span>}
    </button>
  );
}, saysTheSame);

interface CellProps extends Pick<TileProps, 'item' | 'stop' | 'chosen' | 'onOpen'> {
  onTick?: (key: string) => void;
  /** Endstate looks again, so no tick takes a press. */
  busy?: boolean;
}

const Cell = memo(function Cell({ item, stop, chosen, onOpen, onTick, busy }: CellProps) {
  return (
    <div className="relative min-w-0">
      {/* eslint-disable-next-line react/forbid-elements -- one cell of the app list with its own arrow keys; no primitive has this shape */}
      <button
        type="button"
        data-app={item.key}
        data-look={item.look}
        data-tip={item.name}
        aria-label={item.spoken}
        aria-haspopup={onOpen && 'dialog'}
        aria-disabled={!onOpen || undefined}
        tabIndex={stop ? 0 : -1}
        onClick={() => onOpen?.(item.key)}
        className={cn('flex h-full w-full min-w-0 flex-col items-center rounded-2xl px-1.5 pb-2.5 pt-3 transition-colors', onOpen ? 'hover:bg-foreground/[0.06]' : 'cursor-default', FOCUS, chosen && 'bg-foreground/10')}
      >
        <Picture item={item} size={56} />
        <span className={cn('mt-3 line-clamp-2 w-full break-words text-center text-[13px] font-medium leading-tight', (item.look === 'out' || item.look === 'off' || item.look === 'gone') && 'text-muted-foreground')}>{item.name}</span>
        <span className="mt-1 min-h-[16px] w-full break-words text-center text-[12.5px] leading-tight text-muted-foreground">{item.note}</span>
      </button>
      {item.tick && onTick && (
        // eslint-disable-next-line react/forbid-elements -- a round tick on the corner of an icon; the Checkbox primitive is a square control of its own
        <button
          type="button"
          role="checkbox"
          aria-checked={item.tick.on}
          aria-label={item.tick.label}
          aria-disabled={busy || undefined}
          data-tick={item.key}
          tabIndex={stop ? 0 : -1}
          onClick={() => onTick(item.key)}
          className={cn(
            // Larger than the drawn circle, so that a finger or an unsteady pointer hits it.
            'absolute left-1/2 top-0.5 ml-3.5 flex h-7 w-7 items-center justify-center rounded-full aria-disabled:opacity-50',
            FOCUS,
          )}
        >
          <span className={cn('flex h-6 w-6 items-center justify-center rounded-full border-2', item.tick.on ? 'border-background bg-tone-solid text-white' : 'border-muted-foreground bg-background')}>
            {item.tick.on && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />}
          </span>
        </button>
      )}
    </div>
  );
});

/** The name of the app under the pointer or with the focus. The button has it as its name already. */
function NameTip({ area }: { area: HTMLElement | null }) {
  const [tip, setTip] = useState<{ name: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!area) return;
    const show = (event: Event) => {
      const tile = (event.target as HTMLElement).closest<HTMLElement>('[data-tip]');
      // The apps can move below a pointer that rests. Nobody asked for a name then.
      const rests = event instanceof MouseEvent && event.movementX === 0 && event.movementY === 0;
      if (!tile || rests) return setTip(null);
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
  reachable: ReadonlyArray<{ key: string }>;
  openKey: string | null;
  className?: string;
  scrollHeight?: number | null;
  /** The height of a frame that shows all of its apps. */
  height?: number;
  /** The frame is no wider than its apps need. */
  maxWidth?: number;
  /** The most that a frame may take which is as high as its apps. It does not shrink again while a person searches. */
  atMost?: number;
  /** The frame has the height of `atMost`, also around a few apps. */
  fills?: boolean;
  /** The apps that are not dim. The area moves to the first of them when none is in sight. */
  shown?: ReadonlySet<string> | null;
  /** The apps only show, so there is nothing to press or to read out. */
  still?: boolean;
  /** The app that the area keeps in sight. */
  follow?: string;
  /** A screen reader can read each app, also while there is nothing to press. */
  readable?: boolean;
  /** How wide the drawn frame is, when it stands closer around the apps than the page allows. */
  around?: number;
  children: (props: { stop: string | undefined }) => ReactNode;
}

/** The frame with the arrow keys, the names on hover and the button "More below". */
export function AppArea({ reachable, openKey, className, scrollHeight, height, maxWidth, atMost, fills, shown = null, still, follow, readable, around, children }: AreaProps) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [highest, setHighest] = useState(0);
  const { frame, edge } = useFrameMotion();
  /** Only a frame that hides some of its apps cuts them off. In the others an app can pass over the edge on its way. */
  const cuts = !!(scrollHeight || atMost);
  const stop = reachable.some((item) => item.key === at) ? at! : reachable[0]?.key;

  const tiles = useCallback(
    () => Array.from(scroller?.querySelectorAll<HTMLButtonElement>('[data-app]:not(:disabled)') ?? []),
    [scroller],
  );

  const measure = useCallback(() => {
    if (!scroller) return;
    const isMore = !height && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 8;
    // The button goes away at the end, also after a second press while the apps still move. Its focus goes on to the apps.
    if (!isMore && moreButton.current && document.activeElement === moreButton.current) tiles().find(({ tabIndex }) => tabIndex === 0)?.focus({ preventScroll: true });
    setMore(isMore);
    setHighest((now) => Math.max(now, scroller.scrollHeight));
  }, [scroller, height, tiles]);
  useLayoutEffect(measure);

  // A filter or a search with all its apps further down would look as if it had none.
  const lit = shown && [...shown].join('\n');
  useLayoutEffect(() => {
    if (lit === null || !scroller) return;
    closeEdge(scroller);
    const keys = new Set(lit.split('\n'));
    const area = scroller.getBoundingClientRect();
    const found = tiles().filter((tile) => keys.has(tile.dataset.app!)).map(restOf);
    if (found.length === 0 || found.some((tile) => tile.top >= area.top && tile.bottom <= area.bottom)) return;
    scroller.scrollBy({ top: found[0].top - area.top - 24 });
  }, [lit, scroller, tiles]);

  // Only the area moves, never the page.
  useLayoutEffect(() => {
    if (!follow || !scroller) return;
    closeEdge(scroller);
    const followed = Array.from(scroller.querySelectorAll<HTMLElement>('[data-app]')).find(({ dataset }) => dataset.app === follow);
    const tile = followed && restOf(followed);
    const area = scroller.getBoundingClientRect();
    if (tile && (tile.top < area.top || tile.bottom > area.bottom)) scroller.scrollBy({ top: tile.top - area.top - area.height / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [follow, scroller]);

  // A choice can move an app to another group, and a browser drops the focus of an element that moves.
  const focused = useRef<{ kind: 'app' | 'tick'; key: string; at: number } | null>(null);
  useLayoutEffect(() => {
    if (!focused.current || openKey || document.activeElement !== document.body) return;
    const { kind, key, at: place } = focused.current;
    const all = Array.from(scroller?.querySelectorAll<HTMLElement>(`[data-${kind}]:not(:disabled)`) ?? []);
    // An app that is gone leaves the focus to the one that took its place.
    (all.find((element) => element.dataset[kind] === key) ?? all[Math.min(place, all.length - 1)])?.focus();
  }, [reachable, openKey, scroller]);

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
    closeEdge(scroller);
    const edge = scroller.getBoundingClientRect().bottom;
    // The first app that is not wholly in sight. It is the next stop of the Tab key.
    const next = tiles().find((tile) => tile.getBoundingClientRect().bottom > edge);
    const by = next ? next.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24 : scroller.clientHeight;
    const rest = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    if (next) setAt(next.dataset.app!);
    // A little that would be left over is not worth a press, and would cut the last row.
    scroller.scrollBy({ top: rest - by < 24 ? rest : by, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  return (
    <div ref={frame} data-frame style={{ maxWidth }} className={cn('relative mx-auto w-full rounded-[20px] p-0.5 lg:rounded-[26px]', className)}>
      <div ref={edge} aria-hidden="true" className="pointer-events-none absolute inset-0 mx-auto max-w-full origin-top rounded-[inherit] border-2 border-tone/30 bg-tone/[0.045] light:bg-tone/[0.06]" style={{ width: around }} />
      <div className={cn('relative rounded-[18px] lg:rounded-[24px]', cuts && 'overflow-hidden')}>
        <div
          ref={setScroller}
          role="group"
          aria-label="Apps"
          aria-hidden={(still && !readable) || undefined}
          onKeyDown={onKeyDown}
          onScroll={measure}
          onFocus={(event) => {
            const { app, tick } = (event.target as HTMLElement).dataset;
            const key = app ?? tick;
            focused.current = key === undefined ? null : { kind: app === undefined ? 'tick' : 'app', key, at: reachable.findIndex((item) => item.key === key) };
            if (key !== undefined) setAt(key);
          }}
          // Blur to nothing is what a moved element does. Blur to another control is the person.
          onBlur={(event) => { if (event.relatedTarget) focused.current = null; }}
          className={cuts ? 'overflow-y-auto overflow-x-hidden' : 'flow-root'}
          style={atMost ? { maxHeight: atMost, minHeight: fills ? atMost : Math.min(highest, atMost) } : { height: scrollHeight ?? height }}
        >
          {children({ stop })}
        </div>
        <NameTip area={scroller} />
        {more && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-gradient-to-t from-background to-transparent pb-3">
            {!still && <Pill
              ref={moreButton}
              onClick={showMore}
              className="pointer-events-auto h-[30px] border-tone/60 bg-popover px-3.5 text-[13px] font-medium text-popover-foreground hover:bg-secondary"
            >
              More below
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </Pill>}
          </div>
        )}
      </div>
    </div>
  );
}

interface AppsProps {
  items: BoardItem[];
  /** The keys that the filter and the search let through, or null for all. */
  shown: ReadonlySet<string> | null;
  openKey: string | null;
  /** Absent where an app only shows. */
  onOpen?: (key: string) => void;
  /** The apps only show, and this many have a place. It is more than there are while others can still come. */
  slots?: number;
  /** All of them are in sight, however small. */
  dense?: boolean;
  /** The frame stands close around the apps. */
  hugs?: boolean;
  /** The app that stays in sight, by key. */
  follow?: string;
  readable?: boolean;
  /** The room of the frame, when it is not what the page has left. */
  height?: number;
  /** The frame keeps its share of the page, so that what stands below it does so at each number of apps. */
  share?: Share;
  /** The names are of things of the system, and longer than those of apps. */
  wide?: boolean;
  /** The frame is never lower than this. */
  atLeast?: number;
  /** The apps that come do so together, each in its place. */
  atOnce?: boolean;
}

/** So few apps get their names below the icons: two rows, or one in a small window. */
const NAMED = 16;
const NAMED_SMALL = 6;
/** In a large window, more than these stand in two rows. */
const ONE_ROW = 5;
const LABEL = 104;
const WIDE_LABEL = 156;
/** Two lines of a name, and two lines of a note, each with its space above. */
const NAME_HEIGHT = 45;
const NOTE_HEIGHT = 34;
/** Between two rows of names. */
const ROW_GAP = 20;
/** With smaller icons than this the names go too, and the icons can be larger again. */
const LEAST_NAMED = 36;

/** What the icons get of the height of the page, in a large and in a small window, while a person looks at them and while they go into a file. */
const SHARES = { board: [0.411, 0.379], packing: [0.296, 0.272] } as const;
export type Share = keyof typeof SHARES;

/** So few apps that each one has its name in sight, and nobody has to search. */
export const isFew = (count: number, small: boolean): boolean => count <= (small ? NAMED_SMALL : NAMED);

/**
 * The icons with their names, as large as the height allows. They stand in the usual number of columns, or in as many as
 * the width has when that leaves larger icons. Null when the names have no room.
 */
export function fitNamed(count: number, height: number, { largest, usual, most, text }: { largest: number; usual: number; /** As many columns as fit. */ most: number; /** The height of what stands below an icon. */ text: number }): { size: number; columns: number } | null {
  const sizeIn = (columns: number) => {
    const rows = Math.ceil(count / columns);
    return Math.min(largest, Math.floor((height - (rows - 1) * ROW_GAP) / rows) - text);
  };
  const columns = sizeIn(usual) >= Math.min(largest, sizeIn(most)) ? usual : most;
  const size = sizeIn(columns);
  return size < LEAST_NAMED ? null : { size, columns };
}

interface TrayInput {
  /** What each app is called through all steps. */
  names: readonly string[];
  looks?: ReadonlyArray<string | undefined>;
  turns?: ReadonlyArray<string | undefined>;
  /** The apps only show, and this many have a place. */
  slots?: number;
  dense?: boolean;
  /** The room of the frame, when it is not what the page has left. */
  room?: number;
  share?: Share;
  wide?: boolean;
  /** Something stands below the names. */
  hasNotes?: boolean;
  /** The frame is no wider than this. */
  most?: number;
  /** The apps that come do so together, each in its place. */
  atOnce?: boolean;
}

/** Left and right of the apps, in a frame that stands close around them. */
const AROUND = 26;

/** The frame is never lower than this, and the apps stand in its middle. */
const atLeastSo = <T extends { height: number }>(box: T, frame: number | undefined, least: number): { box: T & { marginBlock?: number }; frame: number | undefined } => (
  frame === undefined || frame >= least ? { box, frame } : { box: { ...box, marginBlock: (least - box.height) / 2 }, frame: least }
);

/** How large each tile is, where it stands, and how high the frame around them is. `motion` stands after the tiles, and moves them. */
export function useTray({ names, looks, turns, slots, dense, room, share, wide = false, hasNotes = false, most: widest, atOnce }: TrayInput) {
  const { width: all, height: free, small, close, page } = useRoom();
  const width = Math.min(all, widest ?? all);
  const isOld = useIsOldRoom();
  // The frame and the space inside it.
  const edge = edgeOf(small, close);
  const above = edge / 2 - 2;
  const height = room ?? (share && page > 0 ? Math.min(free, Math.round(page * SHARES[share][small ? 1 : 0]) + edge) : free);
  const label = wide && !small ? WIDE_LABEL : LABEL;
  const most = Math.max(1, Math.floor(width / (label + 8)));
  const text = NAME_HEIGHT + (hasNotes ? NOTE_HEIGHT : 0);
  const usual = small || names.length <= ONE_ROW ? most : Math.min(most, Math.ceil(names.length / 2));
  // Before anybody measured the page, the icons have their usual size.
  const named = slots !== undefined || names.length === 0 || !isFew(names.length, small) ? null
    : fitNamed(names.length, page > 0 ? (room ?? free) - 2 * above : Infinity, { largest: small ? 56 : 72, usual, most, text });
  const fit = named ? null : fitIcons(Math.max(names.length, slots ?? 0), width - (share && page > 0 ? (small ? 120 : 60) : 24), height - edge, small, dense);
  const size = (named ?? fit!).size;
  const shape: TileShape = named
    ? { size, columns: named.columns, width: label, height: size + text, gapX: 8, gapY: ROW_GAP }
    : { size, columns: fit!.columns, width: size, height: size, gapX: fit!.gap, gapY: fit!.gap };
  const tray = placesOf(names.length, shape, slots);
  const keys = useMemo(() => tileKeys(names), [names]);
  const area = useRef<HTMLDivElement>(null);
  return {
    size, keys, area, places: tray.places,
    motion: <TileMotion area={area} keys={keys} places={tray.places} shape={shape} looks={looks} turns={turns} isReady={page > 0} isOld={isOld} atOnce={atOnce} />,
    /** How wide the name below each icon may be, or nothing without names. */
    label: named ? label : undefined,
    box: { width: tray.width, height: tray.height, marginBlock: above },
    /** How wide a frame is that stands close around them. */
    around: tray.width + 2 * AROUND,
    frame: { scrollHeight: fit?.scrollHeight ? Math.min(height - 4, fit.scrollHeight + 22) : null, height: fit?.scrollHeight ? undefined : tray.height + 2 * above, maxWidth: fit && small && share === 'board' ? tray.width + edge : widest },
  };
}

export function AppIcons(props: AppsProps) {
  return useDrawn(<Icons {...props} />, <Icons {...props} items={[]} />);
}

function Icons({ items, shown, openKey, onOpen, slots, dense, hugs, follow, readable, height, share, wide, atLeast = 0, atOnce }: AppsProps) {
  const still = slots !== undefined;
  const names = useMemo(() => items.map(({ seat, name }) => seat ?? name), [items]);
  const { size, keys, area, places, label, box, around, frame, motion } = useTray({ names, looks: items.map(({ look }) => look), turns: items.map(({ turn }) => turn), slots, dense, room: height, share, wide, hasNotes: items.some(({ iconNote }) => iconNote), atOnce });
  const kept = atLeastSo(box, frame.height, atLeast);

  return (
    <AppArea
      reachable={shown ? items.filter((item) => shown.has(item.key)) : items}
      openKey={openKey}
      shown={shown}
      still={still}
      follow={follow}
      readable={readable}
      around={hugs ? around : undefined}
      {...frame}
      height={kept.frame}
    >
      {({ stop }) => (
        <div ref={area} className="relative mx-auto" style={kept.box}>
          {items.map((item, i) => (
            <Tile
              key={keys[i]}
              item={item}
              size={size}
              label={label}
              x={places[i].x}
              y={places[i].y}
              stop={item.key === stop}
              chosen={item.key === openKey}
              dim={openKey !== null || (shown !== null && !shown.has(item.key))}
              still={still}
              onOpen={onOpen}
            />
          ))}
          {motion}
        </div>
      )}
    </AppArea>
  );
}

interface AppListProps {
  groups: BoardGroup[];
  openKey: string | null;
  /** Absent where an app only shows. */
  onOpen?: (key: string) => void;
  onTick?: (key: string) => void;
  busy?: boolean;
}

export function AppList({ groups, openKey, onOpen, onTick, busy }: AppListProps) {
  const { height } = useRoom();
  return (
    <AppArea reachable={groups.flatMap((group) => group.items)} openKey={openKey} atMost={height - 4}>
      {({ stop }) => (
        <div className="space-y-4 px-3 py-4 lg:px-[18px]">
          {groups.map((group) => (
            <section key={group.id} aria-label={group.title}>
              <div className="mb-1 flex min-h-8 items-center justify-between gap-3 px-1.5">
                <h2 className="text-[15px] font-semibold tabular-nums">{group.title}</h2>
                {group.all && (
                  <Button variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={(event) => { if (event.detail < 2) group.all!.onPress(); }}>{group.all.label}</Button>
                )}
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1.5">
                {group.items.map((item) => <Cell key={item.key} item={item} stop={item.key === stop} chosen={item.key === openKey} onOpen={onOpen} onTick={onTick} busy={busy} />)}
              </div>
            </section>
          ))}
        </div>
      )}
    </AppArea>
  );
}
