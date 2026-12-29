/** Cards of which one is there at a time. The old one leaves to one side, and the next one comes from the other. */

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { EASE, MS, play } from '@/lib/motion';

const FAR = 70;

interface SlideProps {
  /** Another card has another one. */
  id: string;
  /** Which way the person goes: 1 to the next card, -1 back. */
  way: 1 | -1;
  children: ReactNode;
}

function Card({ way, isFirst, children }: { way: { current: 1 | -1 }; isFirst: boolean; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = card.current;
    if (!element) return;
    // The first card is part of a page that comes.
    if (!isFirst) play(element, [{ transform: `translateX(${FAR * way.current}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { ms: MS.enter, delay: MS.leave });
    return () => {
      const place = element.parentElement;
      if (!place) return;
      const old = element.cloneNode(true) as HTMLElement;
      old.setAttribute('aria-hidden', 'true');
      old.setAttribute('inert', '');
      for (const part of old.querySelectorAll('[id], [name]')) { part.removeAttribute('id'); part.removeAttribute('name'); }
      Object.assign(old.style, { position: 'absolute', inset: '0 0 auto 0', pointerEvents: 'none' });
      place.appendChild(old);
      const goes = play(old, [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-FAR * way.current}px)`, opacity: 0 }], { ms: MS.leave, easing: EASE.away });
      if (goes) goes.onfinish = goes.oncancel = () => old.remove();
      else old.remove();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each card
  }, []);
  // A block of its own: the margins inside count the same in the copy that leaves.
  return <div ref={card} className="flow-root">{children}</div>;
}

export function Slide({ id, way, children }: SlideProps) {
  const now = useRef<1 | -1>(way);
  now.current = way;
  const first = useRef(id);
  const isFirst = first.current === id;
  if (!isFirst) first.current = '';
  return <div className="relative"><Card key={id} way={now} isFirst={isFirst}>{children}</Card></div>;
}
