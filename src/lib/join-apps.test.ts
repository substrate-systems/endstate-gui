import { describe, expect, it } from 'vitest';
import type { AppEvent } from './apply-utils';
import type { ApplyAction, EndstateVerifyData } from '@/types';
import { allEntries, joinAppActions, joinAppEvents, joinVerifyData, rowOfEntry, THIS_APP_TEXT } from './join-apps';

const winget = (id: string, ref: string, over: Partial<ApplyAction> = {}): ApplyAction =>
  ({ id, ref, driver: 'winget', source: 'winget', name: ref, status: 'to_install', ...over });
const store = (id: string, ref: string, over: Partial<ApplyAction> = {}): ApplyAction =>
  ({ id, ref, driver: 'winget', source: 'msstore', name: ref, status: 'to_install', ...over });
const choco = (id: string, ref: string, over: Partial<ApplyAction> = {}): ApplyAction =>
  ({ id, ref, driver: 'chocolatey', name: ref, status: 'to_install', ...over });
/** An entry that a plan for Linux leaves out, as the engine reports it: no ref, only the source id. */
const left = (id: string, sourceId: string, moduleId = '', over: Partial<ApplyAction> = {}): ApplyAction => ({
  id, ref: null, driver: 'catalog', name: id, status: 'skipped', reason: 'unsupported_on_linux',
  mapping: { sourceId, class: 'unsupported', moduleId }, ...over,
});

const sprocketMaps = {
  packageModuleMap: { 'winget:Sprocket.Suite': ['apps.sprocket'], 'winget:9ZZSPROCKET01': ['apps.sprocket'] },
};
const ids = (rows: ApplyAction[]) => rows.map(row => allEntries([row])!.map(entry => entry.id));

describe('joinAppActions: which entries are one app', () => {
  it('joins winget and the Microsoft Store by their module', () => {
    const rows = joinAppActions([
      winget('sprocket', 'Sprocket.Suite', { name: 'Sprocket' }),
      store('sprocket-store', '9ZZSPROCKET01', { name: 'Sprocket (Preview)' }),
    ], sprocketMaps);
    expect(ids(rows)).toEqual([['sprocket', 'sprocket-store']]);
    expect(rows[0].name).toBe('Sprocket');
  });

  it('joins winget and Chocolatey without a module by the flat name of the winget id', () => {
    const rows = joinAppActions([winget('cog-cog', 'Cog.Cog'), choco('cog', 'cog')], {});
    expect(ids(rows)).toEqual([['cog-cog', 'cog']]);
  });

  it('joins them from the source ids of a plan for another system', () => {
    const rows = joinAppActions([left('cog-cog', 'winget:Cog.Cog'), left('cog', 'chocolatey:cog')], {});
    expect(ids(rows)).toEqual([['cog-cog', 'cog']]);
  });

  it('joins two lines of the same package', () => {
    const rows = joinAppActions([winget('lathe', 'Vendor.Lathe'), winget('lathe-again', 'Vendor.Lathe')], {});
    expect(ids(rows)).toEqual([['lathe', 'lathe-again']]);
  });

  it('never joins by a name that only looks alike', () => {
    const rows = joinAppActions([
      winget('vendora-editor', 'VendorA.Editor', { name: 'Editor' }),
      winget('vendorb-editor', 'VendorB.Editor', { name: 'Editor' }),
      choco('editor', 'editor', { name: 'Editor' }),
    ], {});
    expect(rows).toHaveLength(3);
  });

  it('keeps two programs of one module apart, and a third source with them', () => {
    const maps = { packageModuleMap: {
      'winget:Gadget.Gadget': ['apps.gadget'], 'winget:Gadget.Tray': ['apps.gadget'], 'chocolatey:gadget-portable': ['apps.gadget'],
    } };
    const rows = joinAppActions([
      winget('gadget', 'Gadget.Gadget'), winget('tray', 'Gadget.Tray'), choco('portable', 'gadget-portable'),
    ], maps);
    expect(ids(rows)).toEqual([['gadget'], ['tray'], ['portable']]);
  });

  it('keeps entries of two different modules apart', () => {
    const rows = joinAppActions([winget('cog-cog', 'Cog.Cog'), choco('cog', 'cog')], {
      packageModuleMap: { 'winget:Cog.Cog': ['apps.cog'], 'chocolatey:cog': ['apps.cog-classic'] },
    });
    expect(rows).toHaveLength(2);
  });

  it('keeps a row that the engine added for settings alone apart', () => {
    const rows = joinAppActions([
      winget('sprocket', 'Sprocket.Suite'),
      { id: 'sprocket-settings', driver: 'manual', status: 'present', mapping: { class: 'exact', moduleId: 'apps.sprocket' } },
    ], { ...sprocketMaps, synthesizedAppIds: ['sprocket-settings'] });
    expect(rows).toHaveLength(2);
  });

  it('leaves a single entry as the engine sent it', () => {
    const only = winget('lathe', 'Vendor.Lathe');
    expect(joinAppActions([only], {})[0]).toBe(only);
  });

  it('finds the row of any of its entries', () => {
    const rows = joinAppActions([winget('cog-cog', 'Cog.Cog'), choco('cog', 'cog')], {});
    expect(rowOfEntry(rows, 'cog')).toBe(rows[0]);
    expect(rowOfEntry(rows, 'absent')).toBeUndefined();
  });
});

describe('joinAppActions: the state of the joined app', () => {
  const skipped = (reason: string) => ({ status: 'skipped', reason });
  it.each([
    ['a failure wins over an install here', { status: 'present' }, { status: 'failed', reason: 'install_failed' }, 'failed', 'install_failed'],
    ['a decision wins over an install to come', { status: 'to_install' }, skipped('consent_required'), 'skipped', 'consent_required'],
    ['an install to come wins over a present one', { status: 'present' }, { status: 'to_install' }, 'to_install', undefined],
    ['present wins over unsupported', skipped('unsupported_on_linux'), { status: 'present' }, 'present', undefined],
    ['installed wins over a shared package', skipped('duplicate_package'), { status: 'installed' }, 'installed', undefined],
    ['the person\u2019s own skip is named over unsupported', skipped('unsupported_on_linux'), skipped('excluded_by_profile'), 'skipped', 'excluded_by_profile'],
    ['a manual step is not asked for an app that is here', { status: 'to_install', reason: 'manual_required' }, { status: 'present' }, 'present', undefined],
    ['the setup that waits is named over unsupported', skipped('unsupported_on_linux'), skipped('backend_unavailable'), 'skipped', 'backend_unavailable'],
  ])('%s', (_name, first, second, status, reason) => {
    const [row] = joinAppActions([winget('cog-cog', 'Cog.Cog', first), choco('cog', 'cog', second)], {});
    expect([row.status, row.reason]).toEqual([status, reason]);
  });
});

describe('joinAppActions: Endstate itself', () => {
  const self = left('substratesystems-endstate', 'winget:SubstrateSystems.Endstate', 'apps.endstate', { name: 'Endstate' });

  it('is already here on Linux and macOS, with nothing to choose', () => {
    const [row] = joinAppActions([self], { runningOnUnix: true });
    expect([row.status, row.reason, row.message, row.mapping, row.thisApp]).toEqual(['present', undefined, undefined, undefined, true]);
  });

  it('is left as the engine says on Windows', () => {
    expect(joinAppActions([self], { runningOnUnix: false })[0]).toBe(self);
  });

  it('is recognised by its module, never by its name', () => {
    const other = left('endstate', 'winget:Other.Endstate', '', { name: 'Endstate' });
    expect(joinAppActions([other], { runningOnUnix: true })[0]).toBe(other);
  });

  it('is one row when the capture lists it twice', () => {
    const rows = joinAppActions([self, left('endstate', 'chocolatey:endstate', 'apps.endstate')], { runningOnUnix: true });
    expect(rows).toHaveLength(1);
    expect(allEntries(rows)!.map(entry => entry.status)).toEqual(['present', 'present']);
  });
});

const event = (app: string, statusKey: AppEvent['statusKey'], over: Partial<AppEvent> = {}): AppEvent =>
  ({ app, action: String(statusKey), statusKey, driver: 'winget', name: app, ...over });

describe('joinAppEvents', () => {
  const rows = joinAppActions([
    winget('lathe', 'Vendor.Lathe'),
    winget('sprocket', 'Sprocket.Suite', { name: 'Sprocket', status: 'present' }),
    store('sprocket-store', '9ZZSPROCKET01'),
  ], sprocketMaps);

  it('gives one row per app where its first entry was, naming both sources', () => {
    const restore: AppEvent = { app: 'copy:x', action: 'Restored', statusKey: 'installed', kind: 'restore' };
    const events = [event('Vendor.Lathe', 'to_install'), event('Sprocket.Suite', 'present'), restore, event('9ZZSPROCKET01', 'to_install')];
    const joined = joinAppEvents(events, rows);
    expect(joined.map(row => row.app)).toEqual(['Vendor.Lathe', '9ZZSPROCKET01', 'copy:x']);
    expect(joined[0]).toBe(events[0]);
    expect(joined[1]).toMatchObject({ statusKey: 'to_install', name: 'Sprocket', secondary: 'winget, Microsoft Store' });
    expect(joined[1].title).toBe('winget \u00b7 Sprocket.Suite\nMicrosoft Store \u00b7 9ZZSPROCKET01');
  });

  it('keeps the settings mark of the entry that has settings', () => {
    const joined = joinAppEvents([event('Sprocket.Suite', 'present'), event('9ZZSPROCKET01', 'to_install')], rows, { 'Sprocket.Suite': 'apps.sprocket' });
    expect(joined[0].ref).toBe('Sprocket.Suite');
  });

  it('keeps the failure text of the entry that failed', () => {
    const joined = joinAppEvents([
      event('sprocket', 'present'),
      event('sprocket-store', 'failed', { secondary: 'Couldn\u2019t install this app' }),
    ], rows);
    expect(joined).toHaveLength(1);
    expect(joined[0]).toMatchObject({ statusKey: 'failed', secondary: 'winget, Microsoft Store \u00b7 Couldn\u2019t install this app' });
  });

  it('shows Endstate as present with its own line', () => {
    const self = joinAppActions([left('substratesystems-endstate', 'winget:SubstrateSystems.Endstate', 'apps.endstate', { name: 'Endstate' })], { runningOnUnix: true });
    const [row] = joinAppEvents([event('substratesystems-endstate', 'skipped', { reason: 'unsupported_on_linux', driver: 'catalog' })], self);
    expect(row).toMatchObject({ statusKey: 'present', secondary: THIS_APP_TEXT });
    expect(row.reason).toBeUndefined();
  });
});

describe('joinVerifyData', () => {
  const rows = joinAppActions([
    winget('sprocket', 'Sprocket.Suite', { name: 'Sprocket' }),
    store('sprocket-store', '9ZZSPROCKET01'),
    left('substratesystems-endstate', 'winget:SubstrateSystems.Endstate', 'apps.endstate', { name: 'Endstate' }),
  ], { ...sprocketMaps, runningOnUnix: true });
  const data: EndstateVerifyData = {
    summary: { total: 4, pass: 1, fail: 1, skipped: 2 },
    results: [
      { type: 'app', id: 'sprocket', name: 'Sprocket', status: 'pass' },
      { type: 'app', id: 'sprocket-store', name: 'Sprocket (Preview)', status: 'fail', message: 'Missing - not installed' },
      { type: 'app', id: 'substratesystems-endstate', name: 'Endstate', status: 'skipped', reason: 'unsupported_on_linux' },
      { type: 'file-exists', id: '', status: 'skipped' },
    ],
  };

  it('checks each app once with its worst answer, and leaves out the Endstate check that the engine skipped', () => {
    const joined = joinVerifyData(data, rows);
    expect(joined.summary).toEqual({ total: 2, pass: 0, fail: 1, skipped: 1 });
    expect(joined.results!.map(item => [item.name, item.status])).toEqual([['Sprocket', 'fail'], [undefined, 'skipped']]);
  });

  it('shows an Endstate check that the engine did run as sent', () => {
    const ran = data.results![2];
    const joined = joinVerifyData({ summary: { total: 1, pass: 0, fail: 1 }, results: [{ ...ran, status: 'fail' }] }, rows);
    expect(joined).toMatchObject({ summary: { total: 1, pass: 0, fail: 1 }, results: [{ name: 'Endstate', status: 'fail' }] });
  });

  it('is left alone when no row joins anything', () => {
    expect(joinVerifyData(data, [winget('lathe', 'Vendor.Lathe')])).toBe(data);
  });
});
