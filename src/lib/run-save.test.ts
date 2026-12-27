import { describe, expect, it } from 'vitest';
import { needsSave, saveOf, whyNotSaved, withRepeat } from './run-save';
import type { AlsoChanged, RunApp, RunSave } from './update-answer';

const app = (ref: string, more: Partial<RunApp> = {}): RunApp => ({
  key: ref, source: 'winget', ref, name: ref, status: 'updated', version: '1.0', available: '2.0', installedVersion: '2.0', newest: false, canRetry: false, rebootRequired: false, ...more,
});
/** What the engine said about the save of one result. */
type Word = 'has' | 'lacks' | 'left out' | 'no save' | undefined;
const WORDS: Record<string, Partial<RunApp>> = {
  has: { inSave: true, save: { status: 'saved' } },
  lacks: { inSave: false, save: { status: 'failed', reason: 'write_failed' } },
  'left out': { inSave: false, save: { status: 'saved' } },
  'no save': { save: { status: 'no_save' } },
};
const said = (word: Word, more: Partial<RunApp> = {}, i = 0) => app(`new.${i}`, { ...(word && WORDS[word]), ...more });

describe('what the save has of the results', () => {
  it.each<[Word[], ReturnType<typeof saveOf>, boolean]>([
    [[], undefined, false],
    [['has'], 'saved', false],
    [['lacks', 'lacks'], 'failed', true],
    [['has', 'lacks'], 'in_part', true],
    [['lacks', undefined], 'in_part', true],
    [['has', undefined], 'not_known', true],
    [[undefined], 'not_known', true],
    [['no save', 'no save'], 'no_save', true],
    // Somebody saved between the two runs.
    [['no save', 'has'], 'in_part', true],
    [['no save', 'lacks'], 'failed', true],
    // The engine saved, and left the app out as the person wants it. Another save would do the same.
    [['left out'], 'failed', false],
    [['has', 'left out'], 'in_part', false],
    [['lacks', 'left out'], 'failed', true],
  ])('%j is %s, and a save by hand helps: %s', (words, state, helps) => {
    const results = words.map((word, i) => said(word, {}, i));
    expect(saveOf(results)).toBe(state);
    expect(needsSave(results)).toBe(helps);
  });

  it('counts an app without a clear result as one that can have a new version', () => {
    const lost = (word?: Word) => said(word, { status: 'unknown', onlyEvent: true }, 9);
    expect(saveOf([lost()])).toBeUndefined();
    expect(needsSave([lost('lacks')])).toBe(false);
    expect(saveOf([said('has'), lost()])).toBe('not_known');
    expect(saveOf([said('lacks'), lost()])).toBe('in_part');
    expect(saveOf([said('lacks'), lost('has')])).toBe('in_part');
    expect(saveOf([said('has'), lost('has')])).toBe('saved');
    expect(saveOf([said('lacks'), lost('lacks')])).toBe('failed');
    expect(saveOf([said('no save'), lost()])).toBe('no_save');
    // The engine used a word that the app does not know, and did not say that the new version is there.
    const old = (word: Word) => said(word, { status: 'put_in_line' }, 9);
    expect(saveOf([said('has'), old('left out')])).toBe('saved');
    expect(saveOf([said('has'), old(undefined)])).toBe('saved');
    expect(needsSave([said('has'), old('lacks')])).toBe(false);
    // It did say it, whatever the reason.
    const there = (word: Word) => said(word, { status: 'failed', reason: 'installer_busy', newVersionPresent: true }, 9);
    expect(saveOf([said('has'), there('lacks')])).toBe('in_part');
    expect(saveOf([there('lacks')])).toBeUndefined();
  });

  it('says nothing for an app that waits for a restart or was not updated', () => {
    expect(saveOf([said('lacks', { rebootRequired: true }), said('lacks', { status: 'failed' }), said('has', { status: 'present' })])).toBeUndefined();
  });

  it('gives the reason of the engine when it is the reason for each version', () => {
    const failed = (reason?: string): Partial<RunApp> => ({ inSave: false, save: { status: 'failed', reason } as RunSave });
    expect(whyNotSaved([app('a', failed('write_failed')), app('b', failed('write_failed')), said('has')])).toBe('write_failed');
    expect(whyNotSaved([app('a', failed('write_failed')), app('b', failed('saves_newer'))])).toBeUndefined();
    expect(whyNotSaved([app('a', failed('write_failed')), said('left out')])).toBeUndefined();
    expect(whyNotSaved([said('left out')])).toBeUndefined();
    // Nobody can read a list that is damaged, so the engine does not say what the save has.
    const damaged = app('a', { save: { status: 'failed', reason: 'saves_damaged' } });
    expect([saveOf([damaged]), whyNotSaved([damaged]), needsSave([damaged])]).toEqual(['not_known', 'saves_damaged', true]);
    // Another Endstate wrote the saves, so this one cannot write into them.
    expect(needsSave([app('a', failed('saves_newer'))])).toBe(false);
  });
});

describe('the results after a repeat', () => {
  const also = (ref: string, to?: string): AlsoChanged => ({ key: ref, source: 'winget', ref, name: ref, from: '1.0', to });
  const first = { apps: [said('lacks', { key: 'a' }), app('b', { status: 'failed' })], alsoChanged: [also('x', '3')] };

  it('have the new row of an app that was repeated, and the other apps of both', () => {
    const now = withRepeat(first, { apps: [app('b', { inSave: true })], alsoChanged: [also('y', '4'), also('x', '5')] });
    expect(now.apps.map(({ key, status, inSave }) => [key, status, inSave])).toEqual([['a', 'updated', false], ['b', 'updated', true]]);
    expect(now.alsoChanged.map(({ key, to }) => [key, to])).toEqual([['x', '5'], ['y', '4']]);
    expect(withRepeat(undefined, first)).toEqual(first);
  });

  it('know that there is a save now, when the first run had none', () => {
    const none = { apps: [said('no save', { key: 'a' }), app('b', { status: 'failed' })], alsoChanged: [] };
    expect(saveOf(none.apps)).toBe('no_save');
    const { apps } = withRepeat(none, { apps: [app('b', { inSave: true, save: { status: 'saved' } })], alsoChanged: [also('a', '2.1')] });
    expect([saveOf(apps), needsSave(apps)]).toEqual(['saved', false]);
  });

  it('know that the save took in what the first run could not, and show no app twice', () => {
    for (const to of ['2.0', '2.1', undefined]) {
      expect(withRepeat(first, { apps: [], alsoChanged: [also('a', to)] }))
        .toEqual({ apps: [{ ...first.apps[0], inSave: true, savedLater: to, save: { status: 'saved' } }, first.apps[1]], alsoChanged: first.alsoChanged });
    }
  });
});
