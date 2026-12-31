import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactElement } from 'react';
import { cn } from '@/lib/utils';

export interface Room {
  width: number;
  height: number;
  /** The height of the page. Only the window changes it. */
  page: number;
  /** Whether the window is small, as in the accepted design for 800 by 600. The same width as `lg:`. */
  small: boolean;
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

const heightWithMargins = (element: Element) => {
  const style = getComputedStyle(element);
  return (element as HTMLElement).offsetHeight + (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
};

/**
 * A page of one column that fits its window. The child marked `data-tray` gets what the others leave
 * over, so that the heading, the apps and the button are in sight together at each size.
 */
export function Column({ children, className, tight = false, top = false, page, ...props }: HTMLAttributes<HTMLDivElement> & { /** A name for what stands in the column. With another one, it is measured before the apps are drawn. */ page?: string; /** In a small window the tray gives up room, because what stands below it needs an answer. */ tight?: boolean; /** The heading keeps its place while what stands below it changes. */ top?: boolean }) {
  const outer = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Room>(UNKNOWN);
  const isOld = useRef(false);

  const shown = useRef({ room, page });
  shown.current = { room, page };
  const value = useMemo(() => (room.of === page ? room : { ...room, isUnknown: true }), [room, page]);

  const measure = useCallback(() => {
    const inner = column.current;
    if (!outer.current || !inner) return;
    // Nobody sees the page, or nothing is laid out. The size that it had is the best that there is.
    if (outer.current.clientHeight === 0) return setRoom((now) => (now.isUnknown || now.of !== shown.current.page ? { ...now, isUnknown: false, of: shown.current.page } : now));
    const others = Array.from(inner.children).filter((child) => !(child as HTMLElement).hasAttribute('data-tray'));
    const tray = inner.querySelector<HTMLElement>(':scope > [data-tray]');
    const style = getComputedStyle(outer.current);
    const free = outer.current.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0)
      - others.reduce((total, child) => total + heightWithMargins(child), 0)
      - (tray ? heightWithMargins(tray) - tray.offsetHeight : 0);
    // A control that gets the focus stops above the buttons, which lie over the lower part of a long page.
    outer.current.style.scrollPaddingBottom = `${(inner.querySelector<HTMLElement>('[data-steps]')?.offsetHeight ?? 0) + 16}px`;
    const small = window.innerWidth < 1024;
    const next = { width: inner.clientWidth, height: Math.max(tight && small ? LEAST_TIGHT : LEAST, Math.floor(free)), page: outer.current.clientHeight, small, of: shown.current.page };
    const is = shown.current.room;
    isOld.current = !!is.isUnknown || is.of !== next.of || is.width !== next.width || is.height !== next.height || is.page !== next.page || is.small !== next.small;
    if (isOld.current) setRoom(next);
  }, [tight]);

  // On the first pass the elements are not there yet when `Before` runs.
  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(outer.current!);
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
      <div {...props} ref={outer} onFocusCapture={(event) => { last.current = event.target; off.current = null; }} className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-5 pb-4 pt-3 lg:pb-6 lg:pt-4', className)}>
        <div ref={column} className={cn('mx-auto w-full max-w-[940px]', !top && 'my-auto')}><Before run={measure} />{children}</div>
      </div>
    </OldRoomContext.Provider></RoomContext.Provider>
  );
}
