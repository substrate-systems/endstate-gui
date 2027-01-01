/** The names of a look and their icons: how they come, and that nothing moves for a person who wants no motion. */
import { useRef } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MS } from '@/lib/motion';
import { Face } from './face';
import { TileMotion } from './tile-motion';

const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => ({ playState: 'finished', cancel: () => {} }));
const allow = (motion: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: !motion }));
beforeEach(() => { animate.mockClear(); Element.prototype.animate = animate as never; });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); delete (Element.prototype as { animate?: unknown }).animate; });

const NOT_OLD = { current: false };
const placeOf = (at: number) => ({ x: at * 60, y: 0 });
function Names({ names, atOnce }: { names: string[]; atOnce?: boolean }) {
  const area = useRef<HTMLDivElement>(null);
  return (
    <div><div><div ref={area}>
      {names.map((name) => <span key={name}><i>{name}</i></span>)}
      <TileMotion area={area} keys={names} places={names.map((_, at) => placeOf(at))} shape={{ size: 40, width: 40 }} isReady isOld={NOT_OLD} atOnce={atOnce} />
    </div></div></div>
  );
}

it('come together, each in its place, and none of those that stand there moves', () => {
  allow(true);
  const { rerender } = render(<Names names={['Mail', 'Notes']} atOnce />);
  rerender(<Names names={['Mail', 'Notes', 'Anchor']} atOnce />);
  expect(animate).toHaveBeenCalledTimes(3);
  animate.mock.calls.forEach(([frames, { duration, delay }], at) => {
    const place = `translate(${placeOf(at).x}px, 0px)`;
    expect(frames).toEqual([{ transform: place, opacity: 0 }, { transform: place }]);
    expect([duration, delay]).toEqual([MS.enter, 0]);
  });
});

it('stand there at once with less motion', () => {
  allow(false);
  const { rerender } = render(<Names names={['Mail']} atOnce />);
  rerender(<Names names={['Mail', 'Notes']} atOnce />);
  expect(animate).not.toHaveBeenCalled();
});

it('give way to their icon, which comes over the letters and then stands alone', () => {
  vi.useFakeTimers();
  allow(true);
  const { rerender, container } = render(<Face name="Amber Notes" size={48} />);
  rerender(<Face name="Amber Notes" icon="data:image/png;base64,AAAA" size={48} />);
  expect(container).toHaveTextContent('AN');
  expect(container.querySelector('img')).toHaveClass('animate-icon-in');
  act(() => { vi.advanceTimersByTime(MS.icon); });
  expect(container).not.toHaveTextContent('AN');
  expect(container.querySelector('img')).not.toHaveClass('animate-icon-in');
});

it('give way to their icon at once with less motion', () => {
  allow(false);
  const { rerender, container } = render(<Face name="Amber Notes" size={48} />);
  rerender(<Face name="Amber Notes" icon="data:image/png;base64,AAAA" size={48} />);
  expect(container).not.toHaveTextContent('AN');
  expect(container.querySelector('img')).not.toHaveClass('animate-icon-in');
});
