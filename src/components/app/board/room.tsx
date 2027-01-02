import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactElement } from 'react';
import { cn } from '@/lib/utils';
import { LEAST_GAP, LEAST_ICON } from './fit';

export interface Room {
  width: number;
  height: number;
  /** The height of the page. Only the window changes it. */
  page: number;
  /** Whether the window is small, as in the accepted design for 800 by 600. The same width as `lg:`. */
  small: boolean;
  /** So many apps stand on this page that what is around them stands closer together. */
  close?: boolean;
  /** Nobody measured this page yet. What stands on it now can need another room than the page before it. */
  isUnknown?: boolean;
  /** The page that this is the room of. */
  of?: string;
}

/** Where nothing is laid out, as in a unit test. */
const USUAL: Room = { width: 936, height: 320, page: 0, small: false };
const UNKNOWN: Room = { ...USUAL, isUnknown: true };
const LEAST = 166;
/** Two rows of icons, and the edge of a third. */
const LEAST_TIGHT = 116;
/** An icon of one row stays this large before the page scrolls. */
const LEAST_ALONE = 40;
/** With more apps than this, a page that is not higher than this gives them the room of what is around them. */
const MANY = 120;
const LOW_PAGE = 860;
/** The frame of the apps and the space inside it, above and below them. */
export const edgeOf = (small: boolean, close = false) => (small || close ? 36 : 48);

/** The height that so many apps need without a scroll in their frame, and the one of four rows with the edge of a fifth. */
function heightsOf(apps: number, width: number, small: boolean, close: boolean): { whole: number; rows: number } {
  const pitch = LEAST_ICON + LEAST_GAP;
  const all = Math.ceil(apps / Math.max(1, Math.floor((width - 24) / pitch)));
  return { whole: all * pitch + edgeOf(small, close), rows: Math.ceil(Math.min(all, 4.5) * pitch) + edgeOf(small, close) };
}

/** Few apps need less than the usual least height, so that what asks or answers below them stays in sight. */
const leastFor = (usual: number, apps: number, asList: boolean, whole: number, edge: number): number =>
  (apps === 0 || asList ? usual : Math.min(usual, Math.max(whole, LEAST_ALONE + edge)));

/**
 * The height of the frame of the apps. `free`: what the page leaves over. The page scrolls when that is not enough, and then the
 * frame has all apps in sight, so that nobody has two places to scroll. When all the apps
 * would push the rest far down, the frame scrolls and the page does not.
 */
function roomFor(free: number, least: number, page: number, { whole, rows }: { whole: number; rows: number }, small: boolean): number {
  if (free >= whole) return Math.max(least, free);
  const isTooHigh = whole > page / (small ? 2 : 2.5);
  if (free >= rows && (small || isTooHigh)) return Math.max(least, free);
  return Math.max(least, isTooHigh ? rows : whole);
}

const RoomContext = createContext<Room>(USUAL);
export const useRoom = () => useContext(RoomContext);

/** A tray that is narrower than its page. Its icons are placed for this width. */
export function NarrowTray({ width, children }: { width: number; children: ReactElement }) {
  const room = useRoom();
  const value = useMemo(() => ({ ...room, width: Math.min(room.width, width) }), [room, width]);
  return <RoomContext.Provider value={value}><div className="mx-auto" style={{ maxWidth: width }}>{children}</div></RoomContext.Provider>;
}

/**
 * Before a page has its size, its apps stay as they were on the page before it, or are not there yet. In the same moment
 * they are drawn once, in the right size.
 */
export function useDrawn(now: ReactElement, without: ReactElement): ReactElement {
  const { isUnknown } = useRoom();
  const last = useRef<ReactElement | null>(null);
  if (!isUnknown) last.current = now;
  return last.current ?? without;
}

/** True while this pass was drawn for a room that is over already: the same moment brings another one. */
const OldRoomContext = createContext<{ readonly current: boolean }>({ current: false });
export const useIsOldRoom = () => useContext(OldRoomContext);

/** Its effect runs before those of the elements that stand after it. */
function Before({ run }: { run: () => void }) {
  useLayoutEffect(run);
  return null;
}

/** So far a line can reach into the fade above the buttons and is still easy to read, as the next one does not show yet. */
const FADE = 4;
/** More than this would look like a hole above the heading. */
const MOST_PUSH = 64;

/** Where an element stands on the page, also while it still moves to its place. */
function topOf(element: HTMLElement): number {
  let top = 0;
  for (let at: Element | null = element; at instanceof HTMLElement; at = at.offsetParent) top += at.offsetTop;
  return top;
}

/**
 * How far the page goes down so that nothing lies half under the buttons, which stay in sight while a long page scrolls. A
 * child with `data-lines` can be cut between its own lines.
 */
function pushFor(outer: HTMLElement, inner: HTMLElement, tray: HTMLElement | null, pushed: number, edges: number): number {
  const steps = inner.querySelector<HTMLElement>(':scope > [data-steps]');
  if (!steps || !tray || inner.offsetHeight - pushed + edges <= outer.clientHeight) return 0;
  const start = topOf(inner) + pushed - (parseFloat(getComputedStyle(outer).paddingTop) || 0);
  const fold = outer.clientHeight - steps.offsetHeight - FADE;
  const after = Array.from(inner.children).slice(Array.from(inner.children).indexOf(tray) + 1).filter((child) => child !== steps);
  for (const part of after.flatMap((child) => (child.hasAttribute('data-lines') ? Array.from(child.children) : [child])) as HTMLElement[]) {
    const [top, height] = [topOf(part), part.offsetHeight];
    const bottom = top + height;
    if (height > 0 && top - start < fold && bottom - start > fold) return Math.min(MOST_PUSH, Math.ceil(fold - (top - start)));
  }
  return 0;
}

/** How far the lines with `data-asks` reach behind the buttons when the apps are this high. */
function hiddenAt(height: number, outer: HTMLElement, inner: HTMLElement, tray: HTMLElement, pushed: number): number {
  const steps = inner.querySelector<HTMLElement>(':scope > [data-steps]');
  const start = topOf(inner) + pushed - (parseFloat(getComputedStyle(outer).paddingTop) || 0);
  const fold = outer.clientHeight - (steps?.offsetHeight ?? 0);
  const bottoms = Array.from(inner.querySelectorAll<HTMLElement>('[data-asks]'), (line) => topOf(line) + line.offsetHeight - start);
  return Math.max(0, ...bottoms.map((bottom) => Math.ceil(bottom + height - tray.offsetHeight - fold)));
}

const heightWithMargins = (element: Element) => {
  const style = getComputedStyle(element);
  return (element as HTMLElement).offsetHeight + (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
};

/**
 * A page of one column that fits its window. The child marked `data-tray` gets what the others leave
 * over, so that the heading, the apps and the button are in sight together at each size. What has `data-answer` answers
 * a press: when even the lowest frame leaves no room for it, the page scrolls to it once. Nothing else scrolls the page, so
 * it opens with its heading in sight. On a `tight` page the apps give up their room for what has `data-asks`, which asks the
 * person something, and scroll in their frame.
 */
export function Column({ children, className, tight = false, top = false, page, opens, apps = 0, asList = false, ...props }: HTMLAttributes<HTMLDivElement> & { /** How many apps the page is about. Their icons get their room before what is around them. */ apps?: number; /** They stand in a list, which scrolls by itself. */ asList?: boolean; /** A name for what stands in the column. With another one, it is measured before the apps are drawn. */ page?: string; /** With another one, the page begins at its heading again, also when the person had scrolled. */ opens?: string; /** In a small window the tray gives up room, because what stands below it needs an answer. */ tight?: boolean; /** The heading keeps its place while what stands below it changes. */ top?: boolean }) {
  const outer = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Room>(UNKNOWN);
  const isOld = useRef(false);
  const [push, setPush] = useState(0);
  const pushed = useRef(push);
  pushed.current = push;
  const brought = useRef(new WeakSet<Element>());

  const shown = useRef({ room, page, opens });
  shown.current = { room, page, opens };
  const begun = useRef(opens);
  const value = useMemo(() => (room.of === page ? room : { ...room, isUnknown: true }), [room, page]);

  const measure = useCallback(() => {
    const inner = column.current;
    if (!outer.current || !inner) return;
    // Nobody sees the page, or nothing is laid out. The size that it had is the best that there is.
    if (outer.current.clientHeight === 0) return setRoom((now) => (now.isUnknown || now.of !== shown.current.page ? { ...now, isUnknown: false, of: shown.current.page } : now));
    if (begun.current !== shown.current.opens) outer.current.scrollTop = 0;
    begun.current = shown.current.opens;
    const others = Array.from(inner.children).filter((child) => !(child as HTMLElement).hasAttribute('data-tray'));
    const tray = inner.querySelector<HTMLElement>(':scope > [data-tray]');
    const style = getComputedStyle(outer.current);
    const free = outer.current.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0)
      - others.reduce((total, child) => total + heightWithMargins(child), 0)
      - (tray ? heightWithMargins(tray) - tray.offsetHeight : 0);
    // A control that gets the focus stops above the buttons, which lie over the lower part of a long page.
    outer.current.style.scrollPaddingBottom = `${(inner.querySelector<HTMLElement>('[data-steps]')?.offsetHeight ?? 0) + 16}px`;
    const small = window.innerWidth < 1024;
    const [width, height] = [inner.clientWidth, outer.current.clientHeight];
    const close = apps > MANY && height < LOW_PAGE;
    const heights = heightsOf(apps, width, small, close);
    const least = leastFor(tight && small ? LEAST_TIGHT : LEAST, apps, asList, heights.whole, edgeOf(small, close));
    const wanted = apps === 0 || asList ? Math.max(least, Math.floor(free)) : roomFor(Math.floor(free), least, height, heights, small);
    const hidden = tight && tray && wanted > least ? hiddenAt(wanted, outer.current, inner, tray, pushed.current) : 0;
    const next = { width, height: Math.max(least, wanted - hidden), page: height, small, close, of: shown.current.page };
    const is = shown.current.room;
    isOld.current = !!is.isUnknown || is.of !== next.of || is.width !== next.width || is.height !== next.height || is.page !== next.page || is.small !== next.small || !!is.close !== next.close;
    if (isOld.current) return setRoom(next);
    const down = pushFor(outer.current, inner, tray, pushed.current, (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0));
    setPush(down);
    // Only when the page has its last size. A line that a person has seen is not brought back after they scrolled.
    if (down !== pushed.current) return;
    for (const line of inner.querySelectorAll<HTMLElement>('[data-answer]')) {
      if (!brought.current.has(line)) line.scrollIntoView?.({ block: 'nearest' });
      brought.current.add(line);
    }
  }, [tight, apps, asList]);

  // On the first pass the elements are not there yet when `Before` runs.
  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(outer.current!);
    // What stands in the column can change without a new pass of the column itself.
    observer.observe(column.current!);
    return () => observer.disconnect();
  }, [measure]);

  // A press can take its own button away. The focus then goes to the heading, not to nothing. A control that is off
  // while Endstate works loses the focus too, and has it again afterwards.
  const last = useRef<Element | null>(null);
  const off = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const element = last.current;
    const isLost = document.activeElement === document.body;
    if (!element || (!isLost && document.activeElement !== element)) return;
    if (element.isConnected) {
      if (element.matches(':disabled')) off.current = element;
      else if (isLost && off.current === element) (element as HTMLElement).focus({ preventScroll: true });
      return;
    }
    last.current = null;
    if (isLost) column.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  });

  return (
    <RoomContext.Provider value={value}><OldRoomContext.Provider value={isOld}>
      <div {...props} ref={outer} onFocusCapture={(event) => { last.current = event.target; off.current = null; }} className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-5 pb-4 pt-3', !room.close && 'lg:pb-6 lg:pt-4', className)}>
        <div ref={column} style={push > 0 ? { paddingTop: push } : undefined} className={cn('mx-auto w-full max-w-[940px]', !top && 'my-auto')}><Before run={measure} />{children}</div>
      </div>
    </OldRoomContext.Provider></RoomContext.Provider>
  );
}
