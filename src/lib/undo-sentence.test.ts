import { describe, expect, it } from 'vitest';
import { undoWords, type RestoredParts } from './undo-sentence';

const COPY = { type: 'copy', module: 'apps.notes', target: '/home/user/.notes' };
const LATER = { type: 'a-later-type', module: 'apps.notes', target: '/home/user/.later' };
const words = (rest: Partial<RestoredParts>) => undoWords({ rows: [COPY], modules: ['notes'], ownPart: false, homeManager: false, unverified: false, ...rest });
const NOT_ALL = 'Settings are backed up first. Undo does not bring back everything.';

describe('undoWords', () => {
  it('promises a full undo when Undo brings back every row of the run', () => {
    expect(words({})).toEqual({ sentence: 'Settings are backed up first, and Undo brings them back.', rows: [] });
    // Rows that this run does not have change nothing.
    expect(words({ rows: [COPY, LATER, { type: 'home-manager' }], modules: [] }).sentence).toContain('Undo brings them back.');
  });

  it.each([
    ['a setting of a type that this app does not know', { rows: [COPY, LATER] }, [LATER]],
    ['a Home Manager configuration in the preview', { homeManager: true }, [{ type: 'home-manager' }]],
    ['a Home Manager configuration of the setup itself, which its own list has', { rows: [COPY, { type: 'home-manager' }], ownPart: true, homeManager: true }, []],
  ])('promises no full undo with %s', (_, parts, rows) => {
    expect(words(parts)).toEqual({ sentence: NOT_ALL, rows });
  });

  it('says when nobody can tell whether settings fit', () => {
    const start = 'Endstate cannot check that these settings fit the app versions here. It keeps a copy of what it replaces';
    expect(words({ unverified: true }).sentence).toBe(`${start}, and Undo brings it back.`);
    expect(words({ unverified: true, homeManager: true }).sentence).toBe(`${start}. Undo does not bring back everything.`);
  });
});
