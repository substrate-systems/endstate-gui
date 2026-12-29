import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface Room {
  width: number;
  height: number;
  /** The height of the page. Only the window changes it. */
  page: number;
  /** Whether the window is small, as in the accepted design for 800 by 600. The same width as `lg:`. */
  small: boolean;
}

/** Where nothing is laid out, as in a unit test. */
const USUAL: Room = { width: 936, height: 320, page: 0, small: false };
const LEAST = 166;
/** Two rows of icons, and the edge of a third. */
const LEAST_TIGHT = 116;

const RoomContext = createContext<Room>(USUAL);
export const useRoom = () => useContext(RoomContext);

const heightWithMargins = (element: Element) => {
  const style = getComputedStyle(element);
  return (element as HTMLElement).offsetHeight + (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
};

/**
 * A page of one column that fits its window. The child marked `data-tray` gets what the others leave
 * over, so that the heading, the apps and the button are in sight together at each size.
 */
export function Column({ children, className, tight = false, top = false, ...props }: HTMLAttributes<HTMLDivElement> & { /** In a small window the tray gives up room, because what stands below it needs an answer. */ tight?: boolean; /** The heading keeps its place while what stands below it changes. */ top?: boolean }) {
  const outer = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Room>(USUAL);

  const measure = useCallback(() => {
    const inner = column.current;
    if (!outer.current || !inner || outer.current.clientHeight === 0) return;
    const others = Array.from(inner.children).filter((child) => !(child as HTMLElement).hasAttribute('data-tray'));
    const tray = inner.querySelector<HTMLElement>(':scope > [data-tray]');
    const style = getComputedStyle(outer.current);
    const free = outer.current.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0)
      - others.reduce((total, child) => total + heightWithMargins(child), 0)
      - (tray ? heightWithMargins(tray) - tray.offsetHeight : 0);
    // A control that gets the focus stops above the buttons, which lie over the lower part of a long page.
    outer.current.style.scrollPaddingBottom = `${(inner.querySelector<HTMLElement>('[data-steps]')?.offsetHeight ?? 0) + 16}px`;
    const small = window.innerWidth < 1024;
    const next = { width: inner.clientWidth, height: Math.max(tight && small ? LEAST_TIGHT : LEAST, Math.floor(free)), page: outer.current.clientHeight, small };
    setRoom((now) => (now.width === next.width && now.height === next.height && now.page === next.page && now.small === next.small ? now : next));
  }, [tight]);

  useLayoutEffect(measure);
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
    <RoomContext.Provider value={room}>
      <div {...props} ref={outer} onFocusCapture={(event) => { last.current = event.target; off.current = null; }} className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-5 pb-4 pt-3 lg:pb-6 lg:pt-4', className)}>
        <div ref={column} className={cn('mx-auto w-full max-w-[940px]', !top && 'my-auto')}>{children}</div>
      </div>
    </RoomContext.Provider>
  );
}
