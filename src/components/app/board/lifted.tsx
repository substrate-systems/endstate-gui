/** The picture of the app at work. It comes out of its tile on the board, and goes back there when the app is done. */

import { useLayoutEffect, useRef } from 'react';
import { fly, motionAllowed, MS, slideFrom } from '@/lib/motion';
import type { BoardItem } from './item';
import { Picture } from './picture';
import { land } from './tile-motion';

/** The tile of an app on the board that is there now. */
export const tileOf = (key: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-frame] [data-app="${CSS.escape(key)}"]`);

export function Lifted({ app, size }: { app: Pick<BoardItem, 'key' | 'name' | 'icon'>; size: number }) {
  const picture = useRef<HTMLSpanElement>(null);
  const { key } = app;
  useLayoutEffect(() => {
    const element = picture.current;
    if (!element || !motionAllowed()) return;
    const home = tileOf(key)?.getBoundingClientRect();
    if (home) slideFrom(element, home, { ms: MS.seat });
    // The page with the results can be the one that has the tile by then.
    return () => fly(element, () => tileOf(key), (tile) => land(tile, tile.dataset.look !== 'bad'));
  }, [key]);
  return <span ref={picture} className="relative z-20 block"><Picture item={{ name: app.name, icon: app.icon, look: 'plain' }} size={size} /></span>;
}
