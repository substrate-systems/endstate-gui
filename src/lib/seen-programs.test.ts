import { describe, expect, it } from 'vitest';
import type { ScanAnswer, ScannedApp } from './manage-answer';
import { whatIsKnown } from './manage-known';
import { groupRows, groupTitle, headingFor } from './manage-model';
import { withPrograms, type Program } from './seen-programs';

const app = (name: string, more: Partial<ScannedApp> = {}): ScannedApp => ({ source: 'winget', ref: `Example.${name}`, name, installed: true, manual: false, ...more });
const answer = (...apps: ScannedApp[]): ScanAnswer => ({ apps, sources: [{ source: 'winget', status: 'succeeded' }] });
const join = (apps: ScannedApp[], programs: Program[]) => withPrograms(answer(...apps), programs);
const left = (apps: ScannedApp[], programs: Program[]) => join(apps, programs).programs!.map(({ name }) => name);

describe('the programs that a look names', () => {
  it('stay when the answer does not have them, and give an app the icon that its row lacks', () => {
    const { apps, programs } = join([app('Notes'), app('Mail', { icon: 'own' })], [{ name: 'Notes', icon: 'seen' }, { name: 'Mail', icon: 'seen' }, { name: 'Harbour Scanner', icon: 'scanner' }]);
    expect(apps.map(({ icon }) => icon)).toEqual(['seen', 'own']);
    expect(programs).toEqual([{ name: 'Harbour Scanner', icon: 'scanner' }]);
  });

  it.each<[string, ScannedApp, Program]>([
    ['other capitals', app('cedar notes'), { name: 'Cedar Notes' }],
    ['its version and the processor in the name', app('Cedar Notes'), { name: 'Cedar Notes 4.1.2 (x64)' }],
    ['the processor in words', app('Cedar Notes'), { name: 'Cedar Notes 64-bit' }],
    ['the maker in front, and the same version', app('Cedar Notes', { version: '4.1' }), { name: 'Example Cedar Notes', version: '4.1' }],
  ])('are no second app: %s', (_, row, program) => {
    expect(left([row], [program])).toEqual([]);
  });

  it.each<[string, ScannedApp[], Program[], string[]]>([
    ['another version of an app that the answer has', [app('Cedar 3.11')], [{ name: 'Cedar 3.11' }, { name: 'Cedar 3.12' }], ['Cedar 3.12']],
    ['a longer name with another version', [app('Cedar', { version: '1.0' })], [{ name: 'Cedar Viewer', version: '2.0' }], ['Cedar Viewer']],
    ['the name of an app that is gone', [app('Cedar', { change: 'gone', installed: false })], [{ name: 'Cedar' }], ['Cedar']],
    ['only a version as a name', [app('Cedar')], [{ name: '7.0' }], ['7.0']],
  ])('stay apart: %s', (_, apps, programs, names) => {
    expect(left(apps, programs)).toEqual(names);
  });

  it('take the icon of the last look when nothing else has one', () => {
    expect(withPrograms(answer(app('Notes')), [], ({ ref }) => `before ${ref}`).apps[0].icon).toBe('before Example.Notes');
  });
});

describe('what the screen says with such programs', () => {
  const updates = { phase: 'answered' as const, answer: { checkedAt: '2031-05-04T09:10:00Z', updates: [], notChecked: [], odd: false, sources: [{ source: 'winget', status: 'succeeded' }] } };
  const known = (programs: Program[], apps = [app('Notes')]) => whatIsKnown({ scan: join(apps, programs), updates, save: '', at: '2031-05-04T09:00:00Z', linux: false, changedAt: null });
  const title = (...args: Parameters<typeof known>) => headingFor(known(...args), { filter: 'all', query: '', now: new Date('2031-05-04T10:00:00Z') }).title;
  const seen = [{ name: 'Harbour Scanner', maker: 'Harbour', version: '2.0' }];

  it('counts them as apps on this computer and nowhere else, and shows them after all others', () => {
    const { counts, rows, programs } = known(seen);
    expect(counts).toEqual({ ...known([]).counts, all: 2, here: 2 });
    // A title has as many apps as the list below it.
    expect(groupRows(known(seen), 'all', [...rows, ...programs]).flatMap((group) => group.rows)).toHaveLength(counts.all);
    expect(headingFor(known(seen), { filter: 'all', query: '', now: new Date('2031-05-04T10:00:00Z'), list: { ticks: false } }).title).toBe('Your 2 apps');
    expect(groupRows(known(seen), 'all', [...rows, ...programs]).map(groupTitle)).toEqual(['Apps, 1', 'Also on this computer, 1']);
    expect(groupRows(known(seen), 'apps', rows).map(groupTitle)).toEqual(['Apps, 1']);
  });

  it('says nothing about everything, because nobody looked for their updates', () => {
    expect(title([])).toBe('Everything is up to date');
    expect(title(seen)).toBe('No updates found');
    expect(title(seen, [])).toBe('No apps from a package manager');
  });

  it('makes no second app of one that the look for updates finds', () => {
    const found = { source: 'winget', ref: 'Harbour.Scanner', name: 'Harbour Scanner', version: '2.0' };
    const { rows, programs } = whatIsKnown({
      scan: join([app('Notes')], [{ ...seen[0], icon: 'scanner' }]), save: '', at: '2031-05-04T09:00:00Z', linux: false, changedAt: null,
      updates: { ...updates, answer: { ...updates.answer, updates: [{ ...found, available: '3.0', sent: {} }] } },
    });
    expect(programs).toEqual([]);
    expect(rows.find(({ name }) => name === found.name)).toMatchObject({ icon: 'scanner', update: { kind: 'available' } });
  });

  it('finds them by name', () => {
    expect(headingFor(known(seen), { filter: 'all', query: 'scanner', now: new Date() }).sub).toBe('1 app found: Harbour Scanner');
  });
});
