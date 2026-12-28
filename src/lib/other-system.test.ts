import { describe, expect, it } from 'vitest';
import { countsElsewhere, elsewhereFact, otherSystemsOf, packagesElsewhere, readOtherSystem, type TargetPlan } from './other-system';

const action = (id: string, more: object = {}) => ({ id, currentStatus: 'missing', plannedAction: 'install', ...more });
const skipped = (id: string, mapping: object, reason?: string) => action(id, { currentStatus: 'skipped', plannedAction: 'skip', reason, mapping });
const plan = (more: Partial<TargetPlan>): TargetPlan => ({ target: 'linux', actions: [], ...more });
const wordOf = (row: object) => readOtherSystem(plan({ actions: [row as never] }))!.apps.get('notes')!.is;

describe('otherSystemsOf', () => {
  it('asks for the system that this computer does not have', () => {
    expect(otherSystemsOf('windows')).toEqual(['linux']);
    expect(otherSystemsOf('linux')).toEqual(['windows']);
    expect(otherSystemsOf('darwin')).toEqual(['windows', 'linux']);
    expect(otherSystemsOf(null)).toEqual([]);
  });
});

describe('readOtherSystem', () => {
  it('takes the name of the system from the answer, and nothing from an engine that ignored the option', () => {
    expect(readOtherSystem(plan({ target: 'windows' }))!.name).toBe('Windows');
    expect(readOtherSystem(plan({ target: 'darwin' }))!.name).toBe('macOS');
    expect(readOtherSystem({ actions: [action('notes')] } as unknown as TargetPlan)).toBeNull();
  });

  it.each([
    ['installs', action('notes')],
    ['installs', skipped('notes', { carriedBy: 'paint' }, 'duplicate_package')],
    ['choose', action('notes', { driver: 'manual' })],
    ['choose', skipped('notes', { outcome: 'stand_in', suggestions: [{ id: 'a', name: 'A', note: '' }] })],
    ['choose', skipped('notes', { outcome: 'same_app' }, 'consent_required')],
    ['choose', skipped('notes', { outcome: 'same_app' }, 'unfree_consent_required')],
    ['choose', skipped('notes', { outcome: 'same_app' }, 'native_preview_required')],
    ['choose', skipped('notes', { outcome: 'elsewhere' })],
    ['stays', skipped('notes', { outcome: 'not_needed' })],
    ['stays', skipped('notes', { outcome: 'no_match' })],
    ['unknown', skipped('notes', {}, 'unsupported_on_linux')],
    ['unknown', skipped('notes', { outcome: 'unknown' })],
    ['unknown', skipped('notes', {}, 'something_new')],
  ])('reads %s', (is, row) => {
    expect(wordOf(row)).toBe(is);
  });

  it('counts an app without a row as not known', () => {
    const system = readOtherSystem(plan({ actions: [action('notes'), skipped('paint', { outcome: 'no_match' })] }))!;
    expect(countsElsewhere(['notes', 'paint', 'mail', undefined], system)).toEqual({ installs: 1, choose: 0, stays: 1, unknown: 2 });
  });

  it('counts the packages of the distribution, and the rest of them as not known', () => {
    const system = readOtherSystem(plan({
      actions: [
        action('draw', { mapping: { sourceId: 'apt:draw' } }), skipped('daemon', { sourceId: 'apt:daemon', outcome: 'no_match' }),
        action('notes', { mapping: { sourceId: 'winget:Example.Notes' } }),
      ],
      unmapped: ['apt:tool'], dependencies: ['apt:lib'],
    } as never))!;
    expect(packagesElsewhere({ apt: 6 }, system)).toEqual({ installs: 1, choose: 0, stays: 2, unknown: 3 });
    expect(packagesElsewhere({}, system)).toEqual({ installs: 0, choose: 0, stays: 0, unknown: 0 });
  });
});

describe('elsewhereFact', () => {
  const factOf = (more: Partial<TargetPlan>, id = 'notes') => elsewhereFact(readOtherSystem(plan(more))!, id);

  it('says what a person gets', () => {
    expect(factOf({ actions: [action('notes')] }).app).toBe('Installs by itself');
    expect(factOf({ actions: [skipped('notes', { outcome: 'stand_in', suggestions: [{ id: 'a', name: 'A', note: '' }] })] }).app).toBe('Needs a replacement');
    expect(factOf({ actions: [skipped('notes', { outcome: 'stand_in', suggestions: [{ id: 'a', name: 'Notes', note: '', sameApp: true }] })] }).app).toBe('Asks you first');
    expect(factOf({ actions: [skipped('notes', { outcome: 'elsewhere' })] }).app).toBe('You get it from its maker');
    expect(factOf({ actions: [skipped('notes', { outcome: 'not_needed' })] }).app).toBe('Not needed there');
    expect(factOf({ actions: [skipped('notes', { outcome: 'no_match' })] }).app).toBe('Has no version there');
    expect(factOf({ actions: [skipped('notes', { outcome: 'same_app' }, 'consent_required')] }).app).toBe('Asks you first');
    // The package cannot be installed there, and nobody looked for the app: that is no answer about the app.
    expect(factOf({ actions: [skipped('notes', { outcome: 'unknown' }, 'unsupported_on_linux')] }).app).toBe('Not known');
    expect(factOf({ actions: [skipped('notes', {}, 'unsupported_on_windows')] }).app).toBe('Not known');
    expect(factOf({}).app).toBe('Not known');
  });

  it('says what becomes of the settings', () => {
    const files = (value: string) => factOf({ actions: [action('notes')], modules: [{ moduleId: 'apps.notes', displayName: 'Notes', appIds: ['notes'], files: value }] }).settings;
    expect(files('restored')).toBe('Come along');
    expect(files('by_hand')).toBe('In the file, to copy by hand');
    expect(files('stays')).toBe('Stay in the file');
    expect(files('unknown')).toBe('Not known');
    expect(files('something_new')).toBe('Not known');
  });

  it('counts the preferences that arrive there, also when the files stay', () => {
    const setting = (id: string, status: string) => ({ appId: 'notes', moduleId: 'apps.notes', id, class: 'exact', status });
    const modules = [{ moduleId: 'apps.notes', displayName: 'Notes', appIds: ['notes'], files: 'stays' }];
    expect(factOf({ actions: [action('notes')], modules, settings: [setting('a', 'drift'), setting('b', 'drift'), setting('c', 'skipped')] }).settings).toBe('2 come along');
  });

  it('says nothing about settings of an app that has none in the file', () => {
    expect(factOf({ actions: [action('notes')] }).settings).toBeNull();
  });
});
