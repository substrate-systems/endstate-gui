import { describe, it, expect } from 'vitest';
import { placeBeside } from '@/components/ui/anchored-dialog';
import { lettersOf } from '../board/face';
import { fitIcons } from '../board/fit';
import { nextApp } from '../board/move-between-apps';

describe('the letters of an app without an icon', () => {
  it.each([
    ['Blue Notes', 'BN'], ['paint', 'PA'], ['X', 'X'], ['Ülle õun', 'ÜÕ'], ['(3D) Viewer', '3V'], ['日本語 辞書', '日辞'], ['---', '?'],
  ])('%s: %s', (name, letters) => {
    expect(lettersOf(name)).toBe(letters);
  });
});

describe('how large the icons are', () => {
  it.each([[1, false], [17, false], [110, false], [150, false], [110, true]])('%i apps fit without scrolling (small window: %s)', (count, small) => {
    const [width, height] = small ? [640, 206] : [880, 286];
    const { size, gap, columns, scrollHeight } = fitIcons(count, width, height, small);
    expect(scrollHeight).toBeNull();
    expect(columns * (size + gap)).toBeLessThanOrEqual(width);
    expect(Math.ceil(count / columns) * (size + gap)).toBeLessThanOrEqual(height);
    expect(size).toBeGreaterThanOrEqual(small ? 24 : 26);
  });

  it('scrolls instead of making the icons too small', () => {
    const { size, scrollHeight } = fitIcons(600, 880, 286, false);
    expect(size).toBeGreaterThanOrEqual(26);
    expect(scrollHeight).toBeGreaterThan(200);
  });

  it('has an answer for no apps', () => {
    expect(fitIcons(0, 880, 286, false).scrollHeight).toBeNull();
  });
});

describe('the arrow keys', () => {
  // Three rows; the last one is centred: 0 1 2 / 3 4 5 / 6 7
  const spots = [[0, 0], [50, 0], [100, 0], [0, 50], [50, 50], [100, 50], [25, 100], [75, 100]].map(([left, top]) => ({ left, top }));

  it.each<[number, string, number | null]>([
    [0, 'ArrowRight', 1], [2, 'ArrowRight', 3], [7, 'ArrowRight', 7], [0, 'ArrowLeft', 0],
    [1, 'ArrowDown', 4], [5, 'ArrowDown', 7], [7, 'ArrowDown', 7], [6, 'ArrowUp', 3], [1, 'ArrowUp', 1],
    [4, 'Home', 0], [4, 'End', 7], [4, 'a', null],
  ])('from %i with %s to %s', (from, key, to) => {
    expect(nextApp(spots, from, key)).toBe(to);
  });

  it('reads places that a browser gives, which are no plain objects', () => {
    class Rect { constructor(private x: number, private y: number) {} get left() { return this.x; } get top() { return this.y; } }
    expect(nextApp([new Rect(0, 0), new Rect(0, 50)], 0, 'ArrowDown')).toBe(1);
  });
});

describe('the place of the card', () => {
  const card = { width: 372, height: 300 };
  const view = { width: 1152, height: 752 };

  it('is right of the app, else left of it, and always in the window', () => {
    expect(placeBeside({ left: 100, right: 140, top: 300 }, card, view)).toEqual({ left: 152, top: 276 });
    expect(placeBeside({ left: 900, right: 940, top: 300 }, card, view).left).toBe(900 - 12 - 372);
    expect(placeBeside({ left: 900, right: 940, top: 700 }, card, view).top).toBe(752 - 300 - 12);
    const narrow = placeBeside({ left: 200, right: 240, top: 0 }, card, { width: 500, height: 320 });
    expect(narrow).toEqual({ left: 500 - 372 - 12, top: 12 });
  });
});
