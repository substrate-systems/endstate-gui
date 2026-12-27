/**
 * The apps as icons or as a list. Each is one stop of the Tab key: the arrow keys move between the apps.
 */

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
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
import { useRoom } from './room';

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
  onOpen: (key: string) => void;
}

const Tile = memo(function Tile({ item, stop, chosen, dim, size, label, onOpen }: TileProps) {
  return (
    // eslint-disable-next-line react/forbid-elements -- one tile of a grid of app icons with its own arrow keys; no primitive has this shape
    <button
      type="button"
      data-app={item.key}
      data-look={item.look}
      data-tip={label ? undefined : [item.name, item.iconNote].filter(Boolean).join(' · ')}
      aria-label={item.spoken}
      aria-haspopup="dialog"
      tabIndex={stop ? 0 : -1}
      disabled={dim && !chosen}
      onClick={() => onOpen(item.key)}
      className={cn(
        'relative flex flex-col items-center rounded-[24%] transition duration-150 motion-reduce:transition-none',
        FOCUS,
        label ? 'rounded-2xl' : 'hover:z-10 hover:scale-[1.14] motion-reduce:hover:scale-100',
        dim && !chosen && 'opacity-20',
        chosen && 'z-10',
      )}
      style={label || item.iconNote ? { width: label ?? Math.max(size, 80) } : undefined}
    >
      <Picture item={item} size={size} chosen={chosen} />
      {label && <span className={cn('mt-3 line-clamp-2 w-full break-words text-center text-[13px] font-medium leading-tight', item.look === 'out' && 'text-muted-foreground')}>{item.name}</span>}
      {item.iconNote && <span data-icon-note className="mt-1 w-full text-center text-[12px] leading-tight text-muted-foreground [overflow-wrap:anywhere]">{item.iconNote}</span>}
    </button>
  );
});

interface CellProps extends Pick<TileProps, 'item' | 'stop' | 'chosen' | 'onOpen'> {
  onTick?: (key: string) => void;
}

const Cell = memo(function Cell({ item, stop, chosen, onOpen, onTick }: CellProps) {
  return (
    <div className="relative min-w-0">
      {/* eslint-disable-next-line react/forbid-elements -- one cell of the app list with its own arrow keys; no primitive has this shape */}
      <button
        type="button"
        data-app={item.key}
        data-look={item.look}
        data-tip={item.name}
        aria-label={item.spoken}
        aria-haspopup="dialog"
        tabIndex={stop ? 0 : -1}
        onClick={() => onOpen(item.key)}
        className={cn('flex h-full w-full min-w-0 flex-col items-center rounded-2xl px-1.5 pb-2.5 pt-3 transition-colors hover:bg-foreground/[0.06]', FOCUS, chosen && 'bg-foreground/10')}
      >
        <Picture item={item} size={56} />
        <span className={cn('mt-3 line-clamp-2 w-full break-words text-center text-[13px] font-medium leading-tight', item.look === 'out' && 'text-muted-foreground')}>{item.name}</span>
        <span className="mt-1 min-h-[16px] w-full break-words text-center text-[12.5px] leading-tight text-muted-foreground">{item.note}</span>
      </button>
      {item.tick && onTick && (
        // eslint-disable-next-line react/forbid-elements -- a round tick on the corner of an icon; the Checkbox primitive is a square control of its own
        <button
          type="button"
          role="checkbox"
          aria-checked={item.tick.on}
          aria-label={item.tick.label}
          data-tick={item.key}
          tabIndex={stop ? 0 : -1}
          onClick={() => onTick(item.key)}
          className={cn(
            // Larger than the drawn circle, so that a finger or an unsteady pointer hits it.
            'absolute left-1/2 top-0.5 ml-3.5 flex h-7 w-7 items-center justify-center rounded-full',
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
  reachable: BoardItem[];
  openKey: string | null;
  className?: string;
  scrollHeight?: number | null;
  /** The most that a frame may take which is as high as its apps. It does not shrink again while a person searches. */
  atMost?: number;
  /** The apps that are not dim. The area moves to the first of them when none is in sight. */
  shown?: ReadonlySet<string> | null;
  children: (props: { stop: string | undefined }) => ReactNode;
}

/** The frame with the arrow keys, the names on hover and the button "More below". */
export function AppArea({ reachable, openKey, className, scrollHeight, atMost, shown = null, children }: AreaProps) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [highest, setHighest] = useState(0);
  const stop = reachable.some((item) => item.key === at) ? at! : reachable[0]?.key;

  const tiles = useCallback(
    () => Array.from(scroller?.querySelectorAll<HTMLButtonElement>('[data-app]:not(:disabled)') ?? []),
    [scroller],
  );

  const measure = useCallback(() => {
    if (!scroller) return;
    const isMore = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 8;
    // The button goes away at the end, also after a second press while the apps still move. Its focus goes on to the apps.
    if (!isMore && moreButton.current && document.activeElement === moreButton.current) tiles().find(({ tabIndex }) => tabIndex === 0)?.focus({ preventScroll: true });
    setMore(isMore);
    setHighest((now) => Math.max(now, scroller.scrollHeight));
  }, [scroller, tiles]);
  useLayoutEffect(measure);

  // A filter or a search with all its apps further down would look as if it had none.
  const lit = shown && [...shown].join('\n');
  useLayoutEffect(() => {
    if (lit === null || !scroller) return;
    const keys = new Set(lit.split('\n'));
    const area = scroller.getBoundingClientRect();
    const found = tiles().filter((tile) => keys.has(tile.dataset.app!)).map((tile) => tile.getBoundingClientRect());
    if (found.length === 0 || found.some((tile) => tile.top >= area.top && tile.bottom <= area.bottom)) return;
    scroller.scrollBy({ top: found[0].top - area.top - 24 });
  }, [lit, scroller, tiles]);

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
    const edge = scroller.getBoundingClientRect().bottom;
    // The first app that is not wholly in sight. It is the next stop of the Tab key.
    const next = tiles().find((tile) => tile.getBoundingClientRect().bottom > edge);
    const by = next ? next.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24 : scroller.clientHeight;
    if (next) setAt(next.dataset.app!);
    scroller.scrollBy({ top: by, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  return (
    <div className={cn('relative w-full overflow-hidden rounded-[20px] border-2 border-tone/30 bg-tone/[0.045] lg:rounded-[26px]', className)}>
      <div
        ref={setScroller}
        role="group"
        aria-label="Apps"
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
        className={cn('overflow-x-hidden', scrollHeight || atMost ? 'overflow-y-auto' : 'overflow-hidden')}
        style={atMost ? { maxHeight: atMost, minHeight: Math.min(highest, atMost) } : scrollHeight ? { height: scrollHeight } : undefined}
      >
        {children({ stop })}
      </div>
      <NameTip area={scroller} />
      {more && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-gradient-to-t from-background to-transparent pb-3">
          <Pill
            ref={moreButton}
            onClick={showMore}
            className="pointer-events-auto h-[30px] border-tone/60 bg-popover px-3.5 text-[13px] font-medium text-popover-foreground hover:bg-secondary"
          >
            More below
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </Pill>
        </div>
      )}
    </div>
  );
}

interface AppsProps {
  items: BoardItem[];
  /** The keys that the filter and the search let through, or null for all. */
  shown: ReadonlySet<string> | null;
  openKey: string | null;
  onOpen: (key: string) => void;
}

/** So few apps get their names below the icons: two rows, or one in a small window. */
const NAMED = 16;
const NAMED_SMALL = 6;

export function AppIcons({ items, shown, openKey, onOpen }: AppsProps) {
  const { width, height, small } = useRoom();
  const named = items.length <= (small ? NAMED_SMALL : NAMED);
  // The frame and the space inside it.
  const inside = height - (small ? 36 : 48);
  const fit = named ? { size: small ? 56 : 72, gap: 8, scrollHeight: null } : fitIcons(items.length, width - 24, inside, small);
  return (
    <AppArea reachable={shown ? items.filter((item) => shown.has(item.key)) : items} openKey={openKey} shown={shown} scrollHeight={fit.scrollHeight ? Math.min(height - 4, fit.scrollHeight + 22) : null}>
      {({ stop }) => (
        <div className="mx-auto flex flex-wrap justify-center px-1 py-4 lg:py-[22px]" style={{ gap: named ? '24px 8px' : fit.gap, maxWidth: width }}>
          {items.map((item) => (
            <Tile
              key={item.key}
              item={item}
              size={fit.size}
              label={named ? 104 : undefined}
              stop={item.key === stop}
              chosen={item.key === openKey}
              dim={openKey !== null || (shown !== null && !shown.has(item.key))}
              onOpen={onOpen}
            />
          ))}
        </div>
      )}
    </AppArea>
  );
}

interface AppListProps {
  groups: BoardGroup[];
  openKey: string | null;
  onOpen: (key: string) => void;
  onTick?: (key: string) => void;
}

export function AppList({ groups, openKey, onOpen, onTick }: AppListProps) {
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
                  <Button variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={group.all.onPress}>{group.all.label}</Button>
                )}
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1.5">
                {group.items.map((item) => <Cell key={item.key} item={item} stop={item.key === stop} chosen={item.key === openKey} onOpen={onOpen} onTick={onTick} />)}
              </div>
            </section>
          ))}
        </div>
      )}
    </AppArea>
  );
}

/** The apps that a scan has found so far. They only show: a card has nothing to say yet. */
export function AppsSoFar({ items }: { items: BoardItem[] }) {
  const { width, height, small } = useRoom();
  // The tray has the size that it keeps, so that nothing jumps while it fills.
  const size = Math.min(height, small ? 230 : 320);
  const { size: icon, gap } = fitIcons(Math.max(items.length, 90), width - 44, size - 48, small);
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-[20px] border-2 border-tone/30 bg-tone/[0.045] py-4 lg:rounded-[26px] lg:py-[22px]" style={{ height: size }}>
      <div className="mx-auto flex flex-wrap justify-center px-4" style={{ gap, maxWidth: width }}>
        {items.map((item) => <Picture key={item.key} item={item} size={icon} />)}
      </div>
    </div>
  );
}
