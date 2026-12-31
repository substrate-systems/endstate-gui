/**
 * How large the icons are, so that as many apps as possible show at once. It tries each number of rows
 * and takes the largest icons, with a slight preference for a shape that is three times as wide as high.
 */

export interface Fit {
  size: number;
  gap: number;
  columns: number;
  /** The height of the area when it scrolls, or null when every icon fits. */
  scrollHeight: number | null;
}

/** As small as an icon may get so that all of them are in sight, and what stands between two such icons. */
export const LEAST_ICON = 24;
export const LEAST_GAP = 5;

/** What stands between two icons at so much room for each. With a little more room an icon is never smaller. */
function sizeAt(pitch: number): { size: number; gap: number } {
  const gap = pitch > 66 ? 14 : pitch > 52 ? 11 : pitch > 36 ? 9 : pitch > 30 ? 6 : pitch > 18 ? LEAST_GAP : 3;
  const before = pitch > 66 ? 55 : pitch > 52 ? 43 : pitch > 36 ? 30 : 0;
  const size = Math.max(Math.floor(pitch - gap), before);
  return { size, gap: Math.min(gap, Math.floor(pitch - size)) };
}

/** `dense`: all of them in sight, however small. */
export function fitIcons(count: number, width: number, height: number, small: boolean, dense = false): Fit {
  const largest = small ? 52 : 72;
  const smallest = dense ? 8 : LEAST_ICON;
  let best: Fit & { score: number } = { size: 0, gap: 0, columns: 1, scrollHeight: null, score: -Infinity };
  for (let rows = 1; rows <= count; rows++) {
    const columns = Math.ceil(count / rows);
    const pitch = Math.min(width / columns, height / rows);
    const { size: room, gap } = sizeAt(pitch);
    const size = Math.min(largest, room);
    const score = size - Math.abs(Math.log(columns / rows / 3)) * 5;
    if (score > best.score) best = { size, gap, columns, scrollHeight: null, score };
    // More rows only make the icons smaller from here on.
    if (height / rows < smallest) break;
  }
  if (best.size >= smallest || count === 0) {
    const { score: _score, ...fit } = best;
    return fit;
  }
  // Not all of them fit. With more room they are larger, and some of them stand below the edge.
  const larger = Math.round(Math.min(small ? 26 : 30, Math.max(LEAST_ICON, Math.sqrt(height * 2.8))));
  const gap = larger > LEAST_ICON ? 7 : LEAST_GAP;
  const columns = Math.max(1, Math.floor((width + gap) / (larger + gap)));
  const size = Math.floor((width - (columns - 1) * gap) / columns);
  // Half a row at the lower edge shows that there is more.
  const rows = Math.max(3, Math.round(height / (size + gap)));
  return { size, gap, columns, scrollHeight: Math.round((rows - 0.5) * (size + gap)) };
}
