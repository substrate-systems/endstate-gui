/** The heading of a step takes the place of the one before it: the old words fade while the new ones come. */

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { EASE, leftBehind, motionAllowed, MS, play } from '@/lib/motion';

interface Line { text: string; className: string; left: number; top: number; width: number }
interface Words { step: string; lines: Line[] }

/** In pixels. */
const FAR = 120;
const before = leftBehind<Words>();

/** Where the lines rest, also while they still come. */
function linesOf(root: HTMLElement): Line[] {
  const { top: start } = root.getBoundingClientRect();
  return [...root.children].filter((line) => !(line instanceof HTMLElement && line.dataset.was)).map((line) => {
    const { left: x, width } = line.getBoundingClientRect();
    return { text: line.textContent ?? '', className: line.className, left: x, top: start + (line as HTMLElement).offsetTop, width };
  });
}

/** The old words are for the eye alone: they are no text of the page, so nobody hears or finds them twice. */
function fadeOut({ text, className, left: x, top, width }: Line, root: HTMLElement) {
  const now = root.getBoundingClientRect();
  // On a page of another shape they would lie over something else. A line without a width was measured while nobody saw it.
  if (!text || !width || Math.abs(top - now.top) > FAR) return;
  const old = document.createElement('div');
  old.dataset.was = text;
  old.setAttribute('aria-hidden', 'true');
  old.className = `${className} pointer-events-none before:content-[attr(data-was)]`;
  Object.assign(old.style, { position: 'absolute', margin: '0', maxWidth: 'none', left: `${x - now.left}px`, top: `${top - now.top}px`, width: `${width}px` });
  root.appendChild(old);
  const goes = play(old, [{ opacity: 1 }, { opacity: 0 }], { ms: MS.vanish, easing: EASE.away });
  if (goes) goes.onfinish = goes.oncancel = () => old.remove();
  else old.remove();
}

export function useHeadingMotion(step: string): RefObject<HTMLDivElement> {
  const root = useRef<HTMLDivElement>(null);
  const shown = useRef<Words | null>(null);

  useLayoutEffect(() => {
    const element = root.current;
    if (!element || !motionAllowed()) return;
    const was = shown.current ?? before.read();
    if (was && was.step !== step) {
      const lines = [...element.children];
      for (const line of was.lines) fadeOut(line, element);
      for (const line of lines) play(line, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { ms: MS.enter, delay: MS.vanish });
    }
  }, [step]);

  // After each render, because the words of a step can change while it is there. In the next frame, because the board
  // has just written its tiles, and a read would make the browser lay the page out one more time.
  useLayoutEffect(() => {
    const element = root.current;
    if (!element || !motionAllowed()) return;
    const frame = requestAnimationFrame(() => { shown.current = { step, lines: linesOf(element) }; });
    return () => cancelAnimationFrame(frame);
  });
  useLayoutEffect(() => () => { if (shown.current) before.leave(shown.current); }, []);
  return root;
}
