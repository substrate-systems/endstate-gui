import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appsSoFar, useOneByOne, type FoundApp } from './apps-so-far';
import type { KnownApps } from './known-apps';

const NONE: KnownApps = { apps: [], at: null };
const LAST: KnownApps = { at: '2026-01-02T15:04:00Z', apps: ['Mail', 'Notes', 'Paint'].map((name) => ({ source: 'winget', ref: `Example.${name}`, name })) };
const found = (...names: string[]): FoundApp[] => names.map((name) => ({ key: `app:winget:Example.${name}`, ref: `Example.${name}`, name }));
const programs = (...names: string[]) => new Map<string, string | undefined>(names.map((name) => [name, `icon of ${name}`]));
const shows = ({ items }: { items: { name: string; look: string }[] }) => items.map(({ name, look }) => `${name} ${look}`);

describe('the apps while the engine looks', () => {
  it('save-looking: all names stand there at once and bright, each icon comes when it is read, and nothing is counted', () => {
    const names = appsSoFar(NONE, new Map([['Driver', undefined], ['Mail', undefined]]), null);
    expect(shows(names)).toEqual(['Driver plain', 'Mail plain']);
    expect(names.items.map(({ icon }) => icon)).toEqual([undefined, undefined]);
    expect(names).toMatchObject({ found: null, from: null, slots: 40 });
    const icons = appsSoFar(NONE, new Map([['Driver', undefined], ['Mail', 'icon of Mail']]), null);
    expect(icons.items.map(({ icon }) => icon)).toEqual([undefined, 'icon of Mail']);
    expect(icons.items.map(({ key }) => key)).toEqual(names.items.map(({ key }) => key));
  });

  it('save-looking-none: the box has its places before the first name', () => {
    expect(appsSoFar(NONE, new Map(), null)).toEqual({ items: [], slots: 40, found: null, from: null });
  });

  it('save-looking-settings: the apps that the engine named take the place of the names, and are counted', () => {
    const now = appsSoFar(NONE, programs('Driver', 'Mail', 'Notes'), found('Mail', 'Notes'));
    expect(shows(now)).toEqual(['Mail plain', 'Notes plain']);
    expect(now).toMatchObject({ found: 2, from: null });
    expect(now.items.map(({ icon }) => icon)).toEqual(['icon of Mail', 'icon of Notes']);
  });

  it('save-looking-again: the apps of the last look are bright and keep their places, whatever this one names', () => {
    const before = appsSoFar(LAST, new Map(), null);
    expect(shows(before)).toEqual(['Mail plain', 'Notes plain', 'Paint plain']);
    expect(before).toMatchObject({ found: null, from: LAST.at, slots: 3 });
    for (const now of [appsSoFar(LAST, programs('Anchor', 'Zip'), null), appsSoFar(LAST, programs('Anchor'), found('Notes', 'Zip'))]) {
      expect(now.items).toEqual(before.items);
      expect(now.slots).toBe(before.slots);
    }
    expect(appsSoFar(LAST, new Map(), found('Notes', 'Zip')).found).toBe(2);
  });

  it('does not mark an app as the one that the look is at', () => {
    for (const now of [appsSoFar(LAST, programs('Mail'), found('Mail')), appsSoFar(NONE, programs('Mail'), null), appsSoFar(NONE, new Map(), found('Mail', 'Notes'))]) {
      expect(new Set(now.items.map(({ look }) => look))).toEqual(new Set(['plain']));
    }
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
