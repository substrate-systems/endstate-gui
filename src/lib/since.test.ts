import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MS } from './motion';
import { secondsInWords, useSecondsSince, useShownStep } from './since';

beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 0, 2, 15, 0) }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

it.each([[0, '0 s'], [59, '59 s'], [60, '1 min 0 s'], [100, '1 min 40 s'], [3_725, '62 min 5 s']])('says %i seconds as "%s"', (seconds, words) => {
  expect(secondsInWords(seconds)).toBe(words);
});

it('has the seconds of the clock, also after a page that slept', () => {
  const since = Date.now();
  const { result } = renderHook(() => useSecondsSince(since));
  pass(3_000);
  expect(result.current).toBe(3);
  vi.setSystemTime(Date.now() + 60_000);
  pass(1_000);
  expect(result.current).toBe(64);
});

describe('the step that a card shows', () => {
  const show = () => renderHook(({ step, of }: { step: 'apps' | 'settings' | null; of: string }) => useShownStep(step, of), { initialProps: { step: 'apps', of: 'one' } as { step: 'apps' | 'settings' | null; of: string } });

  it('keeps its time in the next step of one look, and begins anew in another look', () => {
    const { result, rerender } = show();
    const began = result.current!.since;
    pass(5_000);
    rerender({ step: 'settings', of: 'one' });
    expect(result.current).toEqual({ step: 'settings', since: began, leaves: false });
    rerender({ step: 'apps', of: 'two' });
    expect(result.current!.since).toBe(began + 5_000);
  });

  it('fades with the words that it had, and is then gone', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { result, rerender } = show();
    rerender({ step: null, of: 'one' });
    expect(result.current).toMatchObject({ step: 'apps', leaves: true });
    pass(MS.vanish);
    expect(result.current).toBeNull();
  });

  it('is gone at once with less motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { result, rerender } = show();
    rerender({ step: null, of: 'one' });
    expect(result.current).toBeNull();
  });
});
