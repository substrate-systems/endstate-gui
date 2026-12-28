/** Where each icon of a tray stands. The rows are in the middle, and so is the last one. */

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { motionAllowed } from '@/lib/motion';

export interface TileShape {
  /** Of the icon. */
  size: number;
  columns: number;
  /** Of the whole tile: an icon alone, or an icon with its name below. */
  width: number;
  height: number;
  gapX: number;
  gapY: number;
}

export interface Place { x: number; y: number }

export interface Places { places: Place[]; width: number; height: number }

/** With more `slots` than tiles, the places are those of a full tray: nothing moves while it fills. */
export function placesOf(count: number, { columns, width, height, gapX, gapY }: TileShape, slots = count): Places {
  const all = Math.max(count, slots);
  const across = Math.min(columns, Math.max(1, all));
  const rows = Math.ceil(all / across);
  const full = across * (width + gapX) - gapX;
  const places = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / across);
    const inRow = Math.min(across, all - row * across);
    return { x: Math.round((full - (inRow * (width + gapX) - gapX)) / 2) + (i % across) * (width + gapX), y: row * (height + gapY) };
  });
  return { places, width: full, height: rows * (height + gapY) - gapY };
}

const MOVE = { duration: 450, easing: 'cubic-bezier(.2,.7,.2,1)' };

/**
 * Moves the tiles from where they stood to where they stand, and lets new ones spring in. The children of the element
 * stand in the order of `keys`. A browser forgets a CSS transition of an element that changes its order, so this is a script.
 */
export function useGlide(area: RefObject<HTMLElement>, keys: readonly string[], places: readonly Place[], { size, width }: Pick<TileShape, 'size' | 'width'>) {
  const before = useRef<Map<string, Place & { size: number; move?: Animation }>>(new Map());
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    const moves = motionAllowed() && typeof element.animate === 'function';
    const inset = (width - size) / 2;
    const edge = element.getBoundingClientRect();
    const next: typeof before.current = new Map();
    keys.forEach((key, i) => {
      const { x, y } = places[i];
      const tile = element.children[i];
      const was = before.current.get(key);
      const now = { x: x + inset, y, size, move: was?.move };
      next.set(key, now);
      if (!moves || !tile || (was && was.x === now.x && was.y === now.y && was.size === size)) return;
      const rests = { transform: `translate(${x}px, ${y}px)` };
      if (!was) {
        now.move = tile.animate([{ opacity: 0, transform: `translate(${x + width * 0.3}px, ${y + size * 0.3}px) scale(.4)` }, rests], MOVE);
        return;
      }
      let from: Place & { size: number } = was;
      if (was.move?.playState === 'running') {
        const seen = tile.getBoundingClientRect();
        const scale = seen.width / width;
        from = { x: seen.left - edge.left + inset * scale, y: seen.top - edge.top, size: size * scale };
        was.move.cancel();
      }
      const scale = from.size / size;
      now.move = tile.animate([{ transform: `translate(${from.x - inset * scale}px, ${from.y}px) scale(${scale})` }, rests], MOVE);
    });
    before.current = next;
  });
}

/** One name for each tile, so that an app keeps its tile when the engine says more about it. */
export function tileKeys(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const times = (seen.get(name) ?? 0) + 1;
    seen.set(name, times);
    return times === 1 ? name : `${name}\n${times}`;
  });
}
