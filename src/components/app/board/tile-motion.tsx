/**
 * The motion of the apps on a board. A browser forgets the CSS transition of an element that changes its order, so the
 * moves are a script. Only `transform` and `opacity` change, all reads come before all writes, and a new move starts
 * where the tile is seen, also in the middle of another one.
 */

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { MS, motionAllowed, play, waveDelay } from '@/lib/motion';
import { cn } from '@/lib/utils';
import type { Look } from './item';
import type { Place, TileShape } from './places';
import { leaveSeats, leftSeats, takeTurned } from './seats';

type Shape = Pick<TileShape, 'size' | 'width'>;

interface Seen {
  node: HTMLElement;
  /** The icon in the frame around the apps. */
  x: number;
  y: number;
  size: number;
  width: number;
  look?: string;
  turn?: string;
  move?: Animation | null;
}

interface Memory {
  tiles: Map<string, Seen>;
  left: number;
  top: number;
  /** How far the person scrolled the apps. */
  scrolled: number;
  frame: HTMLElement | null;
  isOpen: boolean;
}

/** What gives an open frame its edge back, by the element that scrolls. */
const open = new WeakMap<Element, () => void>();

/** Before anything scrolls the apps: without its edge the frame has nothing to scroll. */
export const closeEdge = (scroller: Element): void => open.get(scroller)?.();

/**
 * On a new page the frame can be smaller than its apps, and then it cuts them off. While they are on their way it does
 * not, so that none is gone at once. True for those that end beyond the edge.
 */
function openEdge(area: HTMLElement): (y: number) => boolean {
  const scroller = area.parentElement;
  const around = scroller?.parentElement;
  if (!scroller || !around || scroller.scrollTop > 0 || scroller.scrollHeight - scroller.clientHeight < 8) return () => false;
  const edge = scroller.clientHeight - area.offsetTop;
  const both = [scroller, around];
  const close = () => {
    clearTimeout(timer);
    scroller.removeEventListener('wheel', close);
    open.delete(scroller);
    for (const element of both) element.style.overflow = '';
  };
  const timer = setTimeout(close, MS.travel);
  for (const element of both) element.style.overflow = 'visible';
  scroller.addEventListener('wheel', close, { passive: true });
  open.set(scroller, close);
  return (y) => y >= edge;
}

/** Scrolls to where a tile comes to rest. */
function restInSight(scroller: HTMLElement, area: HTMLElement, tile: HTMLElement) {
  const top = area.offsetTop + new DOMMatrixReadOnly(tile.style.transform).f;
  const isInSight = top >= scroller.scrollTop && top + tile.offsetHeight <= scroller.scrollTop + scroller.clientHeight;
  if (!isInSight) scroller.scrollTop = top - (scroller.clientHeight - tile.offsetHeight) / 2;
}

/** Top and bottom of the place where a tile comes to rest. On its way it is seen somewhere else. */
export function restOf(tile: HTMLElement): { top: number; bottom: number } {
  const { top, bottom, height } = tile.getBoundingClientRect();
  if (!tile.getAnimations?.().length) return { top, bottom };
  const seen = new DOMMatrixReadOnly(getComputedStyle(tile).transform).f;
  const rests = top - seen + new DOMMatrixReadOnly(tile.style.transform).f;
  return { top: rests, bottom: rests + (tile.offsetHeight || height) };
}

/** Where an icon starts. One that moves already can be half seen. */
interface From extends Place { size: number; opacity?: number }

/** When more than this many go to another place at once, those with a far way do not fly through the others: they fade there. */
const MANY = 24;
/** A far way, as a part of the width of the tray. */
const FAR = 0.3;
/** The part of the time in which they go away. */
const AWAY = 0.35;

interface TileMotionProps {
  /** Its first children are the tiles, in the order of `keys`. This element stands after them. */
  area: RefObject<HTMLElement>;
  keys: readonly string[];
  places: readonly Place[];
  shape: Shape;
  looks?: ReadonlyArray<Look | string | undefined>;
  /** What the person chose for each app. A tile whose choice changes turns once. */
  turns?: ReadonlyArray<string | undefined>;
  /** The page has its size, so the places are the ones that a person sees. */
  isReady: boolean;
  /** The same moment brings another size, so this pass moves nothing. */
  isOld: { readonly current: boolean };
}

const at = (x: number, y: number, scale = 1) => `translate(${x}px, ${y}px)${scale === 1 ? '' : ` scale(${scale})`}`;
const insetOf = ({ width, size }: Shape) => (width - size) / 2;
const isMoving = (move?: Animation | null): move is Animation => move?.playState === 'running';
const boxOf = (element: Element) => { const { left, top, width, height } = element.getBoundingClientRect(); return { left, top, width, height }; };

/** An app that goes: its tile stays for a moment, for the eye alone. React has let go of it. */
function letGo(node: HTMLElement, layer: HTMLElement, from: string) {
  node.setAttribute('inert', '');
  for (const name of ['data-app', 'data-tip', 'aria-label', 'aria-haspopup']) node.removeAttribute(name);
  node.style.transform = from;
  layer.appendChild(node);
  const goes = play(node, [{ opacity: 0, transform: `${from} scale(.55)` }], { ms: MS.enter });
  if (goes) goes.onfinish = goes.oncancel = () => node.remove();
  else node.remove();
}

/** The app came back to its place: it gives a little, and a ring runs out from it. */
export function land(tile: Element, isGood: boolean): void {
  if (tile.firstElementChild) play(tile.firstElementChild, [{ transform: 'none' }, { transform: 'scale(1.18)', offset: 0.35 }, { transform: 'scale(.96)', offset: 0.7 }, { transform: 'none' }], { ms: MS.state });
  const layer = tile.parentElement?.querySelector(':scope > [data-layer]');
  if (!isGood || !layer) return;
  const ring = document.createElement('span');
  const { offsetWidth } = tile as HTMLElement;
  const rests = (tile as HTMLElement).style.transform;
  ring.className = 'absolute left-0 top-0 rounded-[24%] border-2 border-tone';
  Object.assign(ring.style, { width: `${offsetWidth}px`, height: `${offsetWidth}px` });
  layer.appendChild(ring);
  const runs = play(ring, [{ transform: rests, opacity: 0.9 }, { transform: `${rests} scale(1.6)`, opacity: 0 }], { ms: MS.travel });
  if (runs) runs.onfinish = runs.oncancel = () => ring.remove();
  else ring.remove();
}

export function TileMotion({ area, keys, places, shape, looks = [], turns = [], isReady, isOld }: TileMotionProps) {
  const memory = useRef<Memory>({ tiles: new Map(), left: 0, top: 0, scrolled: 0, frame: null, isOpen: false });
  const layer = useRef<HTMLSpanElement>(null);
  const { size, width } = shape;
  const inset = insetOf(shape);

  useLayoutEffect(() => {
    const element = area.current;
    if (!element || !isReady || isOld.current) return;
    const last = memory.current;
    const nodes = keys.map((_, i) => element.children[i] as HTMLElement);
    const moves = motionAllowed() && typeof element.animate === 'function';
    const next: Memory = { tiles: new Map(), left: 0, top: 0, scrolled: 0, frame: element.closest<HTMLElement>('[data-frame]'), isOpen: true };
    const isNew = !last.isOpen;
    const before = isNew && moves ? leftSeats() : null;
    const turned = isNew ? takeTurned() : null;

    // A style that the browser reads when an icon changes, so it is here before anything asks for the layout. The apps
    // of one answer change one after the other.
    if (moves) {
      const changed = keys.flatMap((key, i) => { const was = last.tiles.get(key); return was && was.look !== looks[i] ? [i] : []; });
      changed.forEach((i, n) => nodes[i].style.setProperty('--late', `${waveDelay(n, changed.length, 'light')}ms`));
      // On a new page the marks come when the icons are in their places.
      if (isNew) nodes.forEach((node, i) => node.style.setProperty('--late', `${MS.state + waveDelay(i, nodes.length, 'light')}ms`));
    }

    const inner = element.offsetParent as HTMLElement | null;
    const left = next.left = element.offsetLeft + (inner?.offsetLeft ?? 0);
    const top = next.top = element.offsetTop + (inner?.offsetTop ?? 0);
    next.scrolled = element.parentElement?.scrollTop ?? 0;
    // Other rows can take away what the person had scrolled to.
    const jumped = next.scrolled - last.scrolled;
    /** Where the icon is seen now, in the frame. */
    const seen = (was: Seen): From => {
      if (!isMoving(was.move)) return { x: was.x, y: was.y + jumped, size: was.size };
      const { transform, opacity } = getComputedStyle(was.node);
      const { a, e, f } = new DOMMatrixReadOnly(transform);
      return { x: last.left + e + insetOf(was) * a, y: last.top + f + jumped, size: was.size * a, opacity: Number(opacity) };
    };
    const from = keys.map((key, i): From | null => {
      if (!moves) return null;
      const was = last.tiles.get(key);
      if (was) return seen({ ...was, node: nodes[i] });
      const seat = before?.seats.get(key);
      if (!seat || !before) return null;
      const frame = before.frame ?? next.frame?.getBoundingClientRect() ?? seat;
      return { x: seat.left - frame.left, y: seat.top - frame.top, size: seat.width };
    });
    const stays = new Set(keys);
    const gone = moves ? [...last.tiles].filter(([key]) => !stays.has(key)).map(([, was]) => ({ node: was.node, ...seen(was), inset: insetOf(was), full: was.size })) : [];
    // Read here once: a read between two writes would make the browser work out the styles again for each tile.
    const across = element.offsetWidth;
    const middle = { x: across / 2 - width / 2, y: element.offsetHeight / 2 - size / 2 };

    const travels = keys.filter((_, i) => from[i] && (Math.abs(from[i]!.x - left - places[i].x - inset) >= 1 || Math.abs(from[i]!.y - top - places[i].y) >= 1 || Math.abs(from[i]!.size - size) >= 1)).length;
    const comes = from.filter((place) => !place).length;
    const isBeyond = before ? openEdge(element) : () => false;
    let travelling = 0;
    let coming = 0;
    let turning = 0;
    const turnCount = keys.filter((key, i) => (turned?.has(key) || (last.tiles.has(key) && last.tiles.get(key)!.turn !== turns[i]))).length;
    keys.forEach((key, i) => {
      const { x, y } = places[i];
      const node = nodes[i];
      const was = last.tiles.get(key);
      const now: Seen = { node, x: left + x + inset, y: top + y, size, width, look: looks[i], turn: turns[i], move: was?.move };
      next.tiles.set(key, now);
      if (!moves || !node) return;
      const rests = { transform: at(x, y) };
      const start = from[i];
      if (!start) {
        const isFirst = isNew && !before;
        now.move = play(node, [isFirst
          ? { opacity: 0, transform: at(middle.x, middle.y, 0.2) }
          : { opacity: 0, transform: at(x + width * 0.3, y + size * 0.3, 0.4) }, rests],
        { ms: isFirst ? MS.gather : MS.state, delay: waveDelay(coming++, comes, isFirst ? 'gather' : 'travel') });
      } else if (isMoving(was?.move) ? was!.x !== now.x || was!.y !== now.y || was!.size !== size : Math.abs(start.x - now.x) >= 1 || Math.abs(start.y - now.y) >= 1 || Math.abs(start.size - size) >= 1) {
        const scale = start.size / size;
        // One that moves already goes on at once.
        const delay = isMoving(was?.move) ? 0 : waveDelay(travelling++, travels, 'travel');
        was?.move?.cancel();
        const starts = { transform: at(start.x - left - inset * scale, start.y - top, scale), ...(start.opacity === undefined ? {} : { opacity: start.opacity }) };
        const isFar = travels > MANY && Math.abs(start.x - now.x) > across * FAR;
        now.move = play(node, isBeyond(y) ? [{ ...starts, opacity: 1 }, { ...rests, opacity: 0 }]
          : isFar ? [starts, { ...starts, opacity: 0, offset: AWAY }, { ...rests, opacity: 0, offset: AWAY }, rests]
            : [starts, rests], { ms: MS.travel, delay });
      }
      if (node.firstElementChild && (turned?.has(key) || (was && was.turn !== turns[i]))) {
        play(node.firstElementChild, [{ transform: 'rotateY(90deg)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { ms: MS.flip, delay: waveDelay(turning++, turnCount, 'flip') });
      }
    });
    for (const { node, x, y, size: seenSize, inset: side, full } of gone) {
      const scale = seenSize / full;
      if (layer.current) letGo(node, layer.current, at(x - left - side * scale, y - top, scale));
    }
    memory.current = next;
  });

  useLayoutEffect(() => {
    // Not `area`: it is not there yet when this mounts, because it stands around it.
    const element = layer.current?.parentElement;
    const scroller = element?.parentElement;
    if (!element || !scroller) return;
    const note = () => { memory.current.scrolled = scroller.scrollTop; };
    // A browser scrolls to where the tile is seen on its way, so this comes after it.
    const onFocus = ({ target }: FocusEvent) => {
      const tile = [...memory.current.tiles.values()].find(({ node }) => node === target);
      if (!tile || !(open.has(scroller) || isMoving(tile.move))) return;
      closeEdge(scroller);
      requestAnimationFrame(() => restInSight(scroller, element, tile.node));
    };
    scroller.addEventListener('scroll', note, { passive: true });
    scroller.addEventListener('focusin', onFocus);
    return () => {
      scroller.removeEventListener('scroll', note);
      scroller.removeEventListener('focusin', onFocus);
    };
  }, []);

  // The next page takes the apps from where they are seen now.
  useLayoutEffect(() => () => {
    const { tiles, frame } = memory.current;
    if (!frame || tiles.size === 0 || !motionAllowed()) return;
    leaveSeats(new Map([...tiles].map(([key, tile]) => [key, boxOf(tile.node.firstElementChild ?? tile.node)])), boxOf(frame));
  }, []);

  const busy = looks.indexOf('busy');
  const ring = useRef({ x: 0, y: 0, isShown: false });
  // Without an app at work it fades where it was, but not below the last row: there it would make the apps scroll further.
  const now = busy < 0 ? { x: ring.current.x, y: Math.min(ring.current.y, places[places.length - 1]?.y ?? 0) } : { x: places[busy].x + inset, y: places[busy].y };
  // It goes from app to app. Where none had it, it comes in its place.
  const goes = ring.current.isShown && busy >= 0;
  useLayoutEffect(() => { ring.current = { x: now.x, y: now.y, isShown: busy >= 0 }; });
  return (
    <span ref={layer} data-layer aria-hidden="true" className="pointer-events-none absolute left-0 top-0 z-10">
      <span
        data-ring={busy >= 0 || undefined}
        className={cn('absolute left-0 top-0 rounded-[24%] shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--tone))] duration-state ease-soft motion-reduce:transition-none', goes ? 'transition-[transform,opacity]' : 'transition-opacity', busy < 0 && 'opacity-0')}
        style={{ width: size, height: size, transform: `${at(now.x, now.y)} scale(1.1)` }}
      />
    </span>
  );
}
