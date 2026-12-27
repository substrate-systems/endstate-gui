/** Where an arrow key leads from one app to the next, by where the apps stand on the screen. */

interface Spot {
  left: number;
  top: number;
}

export function nextApp(spots: Spot[], from: number, key: string): number | null {
  if (key === 'Home') return 0;
  if (key === 'End') return spots.length - 1;
  if (key === 'ArrowRight') return Math.min(from + 1, spots.length - 1);
  if (key === 'ArrowLeft') return Math.max(from - 1, 0);
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return null;

  const here = spots[from];
  const down = key === 'ArrowDown';
  // Read one by one: a DOMRect has no fields of its own to copy.
  const beyond = spots.map(({ left, top }, index) => ({ left, top, index })).filter(({ top }) => (down ? top > here.top + 1 : top < here.top - 1));
  if (beyond.length === 0) return from;
  // The nearest row, and in it the app that stands closest above or below.
  const row = down ? Math.min(...beyond.map((spot) => spot.top)) : Math.max(...beyond.map((spot) => spot.top));
  return beyond
    .filter((spot) => Math.abs(spot.top - row) <= 1)
    .reduce((best, spot) => (Math.abs(spot.left - here.left) < Math.abs(best.left - here.left) ? spot : best)).index;
}
