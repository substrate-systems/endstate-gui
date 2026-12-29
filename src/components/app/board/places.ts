/** Where each icon of a tray stands. The rows are in the middle, and so is the last one. */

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

/** One name for each tile, so that an app keeps its tile when the engine says more about it. */
export function tileKeys(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const times = (seen.get(name) ?? 0) + 1;
    seen.set(name, times);
    return times === 1 ? name : `${name}\n${times}`;
  });
}
