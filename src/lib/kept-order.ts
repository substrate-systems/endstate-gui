/** The order of the apps on a screen that a person looks at while answers still come. */

import { useMemo, useRef } from 'react';
import { partsLast } from './app-part';

interface Placed {
  name: string;
}

/** The rows where their names stood, and new ones behind them. */
export function inOrder<T extends Placed>(rows: readonly T[], order: readonly string[]): T[] {
  const places = new Map<string, number>();
  for (const name of order) if (!places.has(name)) places.set(name, places.size);
  const place = ({ name }: T) => places.get(name) ?? places.size;
  return [...rows].sort((a, b) => place(a) - place(b));
}

const byName = <T extends Placed>(rows: readonly T[], isPart: (row: T) => boolean): T[] =>
  partsLast([...rows].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true })), isPart);

/**
 * The apps stand by name until the first package manager says which updates there are. The updates then go to the
 * front, once. From then on no app moves until the person opens the screen again, so that none runs away from the
 * pointer. An app has its name before it has a key, so the order is one of names.
 *
 * `isRanked`: the rows come in the order of the updates.
 */
export function useKeptOrder<T extends Placed>(rows: readonly T[], isRanked: boolean, open: boolean, isPart: (row: T) => boolean): T[] {
  const kept = useRef<{ order: string[] | null; open: boolean }>({ order: null, open });
  return useMemo(() => {
    const isAnew = open && !kept.current.open;
    const order = isAnew ? null : kept.current.order;
    const next = order ? inOrder(rows, order) : isRanked ? [...rows] : byName(rows, isPart);
    kept.current = { order: rows.length === 0 ? order : isRanked || order ? next.map(({ name }) => name) : null, open };
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `isPart` is one function of a module
  }, [rows, isRanked, open]);
}
