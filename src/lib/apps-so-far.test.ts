import { describe, expect, it } from 'vitest';
import { appsSoFar, type FoundApp } from './apps-so-far';
import type { KnownApps } from './known-apps';

const NONE: KnownApps = { apps: [], at: null };
const LAST: KnownApps = { at: '2026-01-02T15:04:00Z', apps: ['Mail', 'Notes', 'Paint'].map((name) => ({ source: 'winget', ref: `Example.${name}`, name })) };
const found = (...names: string[]): FoundApp[] => names.map((name) => ({ key: `app:winget:Example.${name}`, ref: `Example.${name}`, name }));
const programs = (...names: string[]) => new Map<string, string | undefined>(names.map((name) => [name, `icon of ${name}`]));
const looks = ({ items }: { items: { name: string; look: string }[] }) => items.map(({ name, look }) => `${name} ${look}`);

describe('the apps while the engine looks', () => {
  it('stand as the last look had them, with its time, until the engine names one', () => {
    const before = appsSoFar(LAST, new Map(), [], 0, false);
    expect(looks(before)).toEqual(['Mail wait', 'Notes wait', 'Paint wait']);
    expect(before).toMatchObject({ found: null, newest: null, from: LAST.at, slots: 3 });
    const after = appsSoFar(LAST, new Map(), found('Notes', 'Zip'), 2, true);
    expect(looks(after)).toEqual(['Mail wait', 'Notes plain', 'Paint wait', 'Zip plain']);
    expect(after).toMatchObject({ found: 2, from: null });
  });

  it('come one after the other, and the last one is marked', () => {
    const now = appsSoFar(NONE, new Map(), found('Mail', 'Notes', 'Paint'), 2, false);
    expect(looks(now)).toEqual(['Mail plain', 'Notes busy']);
    expect(now).toMatchObject({ found: 2, newest: 'Notes' });
  });

  it('keep the size of the tray while others can come, and take their own when all are named', () => {
    expect(appsSoFar(NONE, new Map(), found('Mail', 'Notes'), 2, false).slots).toBe(40);
    expect(appsSoFar(NONE, new Map(), found('Mail', 'Notes'), 2, true).slots).toBe(2);
  });

  it('counts no program that only the uninstall list names, and drops it when the engine names the apps', () => {
    const early = appsSoFar(NONE, programs('Paint', 'Driver'), [], 0, false);
    expect(looks(early)).toEqual(['Driver plain', 'Paint plain']);
    expect(early.found).toBeNull();
    const now = appsSoFar(NONE, programs('Paint', 'Driver'), found('Mail', 'Paint'), 0, true);
    expect(looks(now)).toEqual(['Paint plain']);
    expect(now.items[0].icon).toBe('icon of Paint');
  });

  it('light up when the uninstall list names them, and stay from the last look', () => {
    expect(looks(appsSoFar(LAST, programs('Mail'), [], 0, false))).toEqual(['Mail plain', 'Notes wait', 'Paint wait']);
  });
});
