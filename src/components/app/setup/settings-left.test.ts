import { describe, expect, it } from 'vitest';
import type { AppRow } from './app-rows';
import type { StayedOut } from './run-rows';
import { settingsLeft } from './settings-left';

const row = (id: string, name: string, group = 'installed') => ({ key: id, name, group, action: { id } }) as unknown as AppRow;
const left = (more: Partial<StayedOut>): StayedOut => ({ names: ['Reader'], of: [{ module: 'apps.reader', owners: ['reader'] }], ...more }) as StayedOut;
const ownOf = (more: Partial<StayedOut>, rows = [row('reader', 'Reader')]) => settingsLeft([left(more)], rows).own[0];

describe('the settings that are left after a run', () => {
  it('says what to do, and calls only a failure or an open app something to change', () => {
    expect(ownOf({ waits: 'start' })).toMatchObject({ says: 'Open it once and close it. Then put its settings in', warns: false, press: 'Put settings in' });
    expect(ownOf({ waits: 'close' })).toMatchObject({ says: 'It was open, so its settings did not come back. Close it first', warns: true, press: 'Try again' });
    expect(ownOf({ waits: 'start', isPart: true }).says).toBe('Open it once and close it. Then put some of its settings in');
  });

  it('gives a button only where the same again can help, and leaves out the words that say so', () => {
    expect(ownOf({ failed: true, why: 'Endstate put back what was there before. Set up again to try once more.' })).toMatchObject({ says: 'Its settings are not in. Endstate put back what was there before.', press: 'Try again' });
    expect(ownOf({ failed: true, why: 'This version of Endstate cannot put these settings back here' }).press).toBeUndefined();
  });

  it('gives each app a row of its own', () => {
    const both = left({ waits: 'start', names: ['Reader', 'Player'], of: [{ module: 'apps.reader', owners: ['reader'] }, { module: 'apps.player', owners: ['player'] }] as StayedOut['of'] });
    expect(settingsLeft([both], [row('reader', 'Reader'), row('player', 'Player')]).own.map(({ name, module }) => [name, module])).toEqual([['Reader', 'apps.reader'], ['Player', 'apps.player']]);
  });

  it('leaves the settings of an app that did not install to the row of that app', () => {
    expect(settingsLeft([left({ misses: 'install' })], [row('reader', 'Reader', 'failed')])).toEqual({ own: [], rest: [] });
  });

  it('keeps what needs a list for the lines below the apps', () => {
    const some = left({ failed: true, files: [{ file: 'a.ini' }] as unknown as StayedOut['files'] });
    expect(settingsLeft([some], [row('reader', 'Reader')])).toEqual({ own: [], rest: [some] });
  });
});
