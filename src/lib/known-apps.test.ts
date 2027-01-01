import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetKnownApps, forgetPrograms, iconOf, noteProgram, rememberApps, rememberIcons, useKnownApps, useProgramsHere } from './known-apps';

const icon = (letter: string) => `data:image/png;base64,${letter.repeat(8)}`;
const app = (name: string, more: object = {}) => ({ source: 'winget', ref: `Example.${name}`, name, ...more });

beforeEach(forgetKnownApps);

describe('the apps of the last look', () => {
  it('give an icon by the package, and by a name that only one app has', () => {
    rememberApps([app('Notes', { icon: icon('A') }), app('Mail', { icon: icon('B') }), { ...app('Mail'), ref: 'Other.Mail', icon: icon('C') }]);
    expect(iconOf({ refs: ['example.notes'] })).toBe(icon('A'));
    expect(iconOf({ refs: [undefined, 'Unknown.Notes'], name: 'notes' })).toBe(icon('A'));
    expect(iconOf({ refs: ['Other.Mail'] })).toBe(icon('C'));
    expect(iconOf({ name: 'Mail' })).toBeUndefined();
  });

  it('keep an icon that the next look could not read, and take no other picture than a PNG', () => {
    rememberApps([app('Notes', { icon: icon('A') })]);
    rememberApps([app('Notes'), app('Mail', { icon: 'https://example.test/mail.png' })]);
    expect(iconOf({ refs: ['Example.Notes'] })).toBe(icon('A'));
    expect(iconOf({ refs: ['Example.Mail'] })).toBeUndefined();
  });

  it('get the icons that a setup showed, for a package that no look has here', () => {
    rememberApps([app('Notes', { icon: icon('A') })]);
    rememberIcons([{ ref: 'org.example.Paint', icon: icon('D') }, { ref: 'Example.Notes', icon: icon('E') }, { ref: null, icon: icon('F') }, { ref: 'org.example.Chat', icon: 'https://example.test/chat.png' }]);
    rememberApps([app('Notes', { icon: icon('A') })]);
    expect(iconOf({ refs: ['org.example.Paint'], name: 'Paint' })).toBe(icon('D'));
    expect(iconOf({ refs: ['Example.Notes'] })).toBe(icon('A'));
    expect(iconOf({ refs: ['org.example.Chat'] })).toBeUndefined();
    forgetKnownApps();
    expect(iconOf({ refs: ['org.example.Paint'] })).toBeUndefined();
  });

  it('stay when a look finds nothing', () => {
    const { result } = renderHook(() => useKnownApps());
    act(() => rememberApps([app('Notes')], '2026-01-02T00:00:00Z'));
    act(() => rememberApps([{ name: 'no package' }, null]));
    expect(result.current).toMatchObject({ at: '2026-01-02T00:00:00Z', apps: [{ name: 'Notes' }] });
  });
});

it('tells the screen of many programs at once, and forgets them with the next answer', () => {
  vi.useFakeTimers();
  try {
    const { result } = renderHook(() => useProgramsHere());
    act(() => { noteProgram({ name: 'Notes' }); noteProgram({ name: 'Mail' }); noteProgram({ name: 'Notes', icon: icon('A') }); });
    expect(result.current.size).toBe(0);
    act(() => { vi.advanceTimersByTime(100); });
    expect([...result.current]).toEqual([['Notes', icon('A')], ['Mail', undefined]]);
    act(() => rememberApps([app('Notes')]));
    expect(result.current.size).toBe(0);
    act(() => { noteProgram({ name: 'Notes' }); forgetPrograms(); vi.advanceTimersByTime(100); });
    expect(result.current.size).toBe(0);
  } finally { vi.useRealTimers(); }
});
