import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appsSoFar, useOneByOne, type FoundApp } from './apps-so-far';
import type { KnownApps } from './known-apps';

const NONE: KnownApps = { apps: [], at: null };
const LAST: KnownApps = { at: '2026-01-02T15:04:00Z', apps: ['Mail', 'Notes', 'Paint'].map((name) => ({ source: 'winget', ref: `Example.${name}`, name })) };
const found = (...names: string[]): FoundApp[] => names.map((name) => ({ key: `app:winget:Example.${name}`, ref: `Example.${name}`, name }));
const programs = (...names: string[]) => new Map<string, string | undefined>(names.map((name) => [name, `icon of ${name}`]));
const looks = ({ items }: { items: { name: string; look: string }[] }) => items.map(({ name, look }) => `${name} ${look}`);

const SO_FAR = { all: false };
const ALL = { all: true };

describe('the apps while the engine looks', () => {
  it('save-looking-again: stand as the last look had them, with its time, and light up one after the other', () => {
    const before = appsSoFar(LAST, new Map(), [], SO_FAR);
    expect(looks(before)).toEqual(['Mail wait', 'Notes wait', 'Paint wait']);
    expect(before).toMatchObject({ found: null, newest: null, from: LAST.at, slots: 3 });
    const after = appsSoFar(LAST, new Map(), found('Notes', 'Zip'), ALL);
    expect(looks(after)).toEqual(['Mail wait', 'Notes plain', 'Paint wait', 'Zip plain']);
    expect(after).toMatchObject({ found: 2, again: 1, from: LAST.at });
  });

  it('light up together when the engine names several, and the last one is marked while it goes on', () => {
    const now = appsSoFar(NONE, new Map(), found('Mail', 'Notes'), SO_FAR);
    expect(looks(now)).toEqual(['Mail plain', 'Notes busy']);
    expect(now).toMatchObject({ found: 2, newest: 'Notes' });
    expect(looks(appsSoFar(NONE, new Map(), found('Mail', 'Notes'), ALL))).toEqual(['Mail plain', 'Notes plain']);
  });

  it('stay all through one look, with the size of the tray, and only those that the engine named count', () => {
    const seen = programs('Driver', 'Mail', 'Notes', 'Paint');
    const steps = [
      appsSoFar(NONE, seen, [], SO_FAR),
      appsSoFar(NONE, seen, found('Paint'), SO_FAR),
      appsSoFar(NONE, seen, found('Paint', 'Mail'), SO_FAR),
      appsSoFar(NONE, seen, found('Paint', 'Mail'), ALL),
    ];
    for (const { items, slots } of steps) {
      expect(items.map(({ name }) => name)).toEqual(['Driver', 'Mail', 'Notes', 'Paint']);
      expect(slots).toBe(40);
    }
    expect(steps.map((step) => step.found)).toEqual([null, 1, 2, 2]);
    expect(looks(steps[0])).toEqual(['Driver wait', 'Mail wait', 'Notes wait', 'Paint wait']);
    expect(looks(steps[3])).toEqual(['Driver wait', 'Mail plain', 'Notes wait', 'Paint plain']);
    expect(steps[3].items.map(({ icon }) => icon)).toEqual(['Driver', 'Mail', 'Notes', 'Paint'].map((name) => `icon of ${name}`));
  });

  it('never get fewer or larger while a long list becomes named', () => {
    const names = Array.from({ length: 165 }, (_, i) => `App ${i}`);
    const seen = programs(...names);
    const sizes = [0, 1, 40, 109, 165].map((count) => { const { items, slots } = appsSoFar(NONE, seen, found(...names.slice(0, count)), { all: count === 165 }); return [items.length, slots]; });
    expect(new Set(sizes.map(String))).toEqual(new Set(['165,180']));
  });

  it('are bright by the list of programs alone where the look says nothing else before its end', () => {
    expect(looks(appsSoFar(LAST, programs('Mail'), [], { all: false, bySight: true }))).toEqual(['Mail plain', 'Notes wait', 'Paint wait']);
    expect(looks(appsSoFar(NONE, programs('Mail'), [], { all: false, bySight: true }))).toEqual(['Mail plain']);
  });
});

describe('useOneByOne', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('goes on while more apps come faster than it shows them', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { result, rerender } = renderHook(({ total }) => useOneByOne(total), { initialProps: { total: 0 } });
    for (let total = 1; total <= 20; total++) {
      rerender({ total });
      act(() => { vi.advanceTimersByTime(20); });
    }
    expect(result.current).toBeGreaterThan(4);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current).toBe(20);
  });
});
