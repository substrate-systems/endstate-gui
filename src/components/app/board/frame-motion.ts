/**
 * The motion of the frame around the apps. Its place and its height change at once, and the eye sees it go there: the
 * frame moves, and its edge, which is an element of its own, is stretched. A new height in each frame would lay out the page.
 */

import { useLayoutEffect, useRef } from 'react';
import { MS, play } from '@/lib/motion';
import { useRoom } from './room';
import { leftSeats } from './seats';

const matrixOf = (element: Element) => new DOMMatrixReadOnly(getComputedStyle(element).transform);
const isRunning = (move: Animation | null) => move?.playState === 'running';

export function useFrameMotion() {
  const frame = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const last = useRef<{ left: number; top: number; width: number; height: number; page: number } | null>(null);
  const moves = useRef<{ goes: Animation | null; grows: Animation | null }>({ goes: null, grows: null });
  const { page } = useRoom();

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element || !edge.current || page === 0) return;
    // These are the ones of the layout, whatever moves now.
    const now = { left: element.offsetLeft, top: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight, page };
    const was = last.current;
    last.current = now;
    let from: { x: number; y: number; height: number } | null = null;
    if (!was) {
      const before = leftSeats()?.frame;
      const rect = element.getBoundingClientRect();
      if (before) {
        from = { x: before.left - rect.left, y: before.top - rect.top, height: before.height };
        // What stands below comes when the frame has left its place.
        for (let below = element.closest('[data-tray]')?.nextElementSibling; below; below = below.nextElementSibling) play(below, [{ opacity: 0 }, { opacity: 1 }], { ms: MS.enter, delay: MS.enter });
      }
    // A window that gets another size moves nothing: the page has to be there with it.
    } else if (was.page === page && was.width === now.width && (was.left !== now.left || was.top !== now.top || was.height !== now.height)) {
      const { goes, grows } = moves.current;
      const seen = isRunning(goes) ? matrixOf(element) : null;
      const stretch = isRunning(grows) ? matrixOf(edge.current).d : 1;
      from = { x: was.left - now.left + (seen?.e ?? 0), y: was.top - now.top + (seen?.f ?? 0), height: was.height * stretch };
    }
    if (!from) return;
    const { goes, grows } = moves.current;
    goes?.cancel();
    grows?.cancel();
    moves.current = {
      goes: from.x || from.y ? play(element, [{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: 'none' }], { ms: MS.travel }) : null,
      grows: from.height !== now.height ? play(edge.current, [{ transform: `scaleY(${from.height / now.height})` }, { transform: 'none' }], { ms: MS.travel }) : null,
    };
  });

  return { frame, edge };
}
