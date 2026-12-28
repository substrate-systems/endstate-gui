import { describe, expect, it } from 'vitest';
import { placesOf, tileKeys } from './places';

const shape = { size: 10, width: 10, height: 10, columns: 3, gapX: 2, gapY: 2 };

describe('the places of the icons', () => {
  it('fills rows, with the last one in the middle', () => {
    expect(placesOf(4, shape)).toEqual({ width: 34, height: 22, places: [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 24, y: 0 }, { x: 12, y: 12 }] });
  });

  it('gives each app its place in the full tray, so that none moves while it fills', () => {
    const full = placesOf(6, shape);
    for (const count of [1, 3, 5]) expect(placesOf(count, shape, 6)).toEqual({ ...full, places: full.places.slice(0, count) });
  });

  it('knows an app by its name, also when two have the same', () => {
    expect(new Set(tileKeys(['Notes', 'Mail', 'Notes'])).size).toBe(3);
    expect(tileKeys(['Notes'])).toEqual(tileKeys(['Notes', 'Notes']).slice(0, 1));
  });
});
