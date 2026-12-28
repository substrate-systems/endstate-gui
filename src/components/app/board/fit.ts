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

/** `dense`: all of them in sight, however small. */
export function fitIcons(count: number, width: number, height: number, small: boolean, dense = false): Fit {
  const largest = small ? 52 : 72;
  // Little room makes them smaller first, and only then some of them stand below the edge.
  const smallest = dense ? 8 : Math.round(Math.min(small ? 26 : 30, Math.max(22, Math.sqrt(height * 2.8))));
  let best: Fit & { score: number } = { size: 0, gap: 0, columns: 1, scrollHeight: null, score: -Infinity };
  for (let rows = 1; rows <= count; rows++) {
    const columns = Math.ceil(count / rows);
    const pitch = Math.min(width / columns, height / rows);
    const gap = pitch > 66 ? 14 : pitch > 52 ? 11 : pitch > 36 ? 9 : pitch > 18 ? 6 : 3;
    const size = Math.min(largest, Math.floor(pitch - gap));
    const score = size - Math.abs(Math.log(columns / rows / 3)) * 5;
    if (score > best.score) best = { size, gap, columns, scrollHeight: null, score };
    // More rows only make the icons smaller from here on.
    if (height / rows < smallest) break;
  }
  if (best.size >= smallest || count === 0) {
    const { score: _score, ...fit } = best;
    return fit;
  }
  const gap = 7;
  const columns = Math.max(1, Math.floor((width + gap) / (smallest + gap)));
  const size = Math.floor((width - (columns - 1) * gap) / columns);
  // Half a row at the lower edge shows that there is more.
  const rows = Math.max(3, Math.round(height / (size + gap)));
  return { size, gap, columns, scrollHeight: Math.round((rows - 0.5) * (size + gap)) };
}
