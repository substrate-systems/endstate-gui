import { describe, expect, it } from 'vitest';
import { reconcileLiveActivity, type AppEvent } from './apply-utils';
import { homeManagerRow } from './home-manager-item';
import type { ApplyAction, EndstateVerifyData } from '@/types';
import { allEntries, appOfSource, entriesOfApp, joinAppActions, joinAppEvents, joinVerifyData, namesakeSources, packagesOf, rowFinder, rowsOfEvents, sourcesOf, THIS_APP_TEXT, unusualManagersOf, versionsOf, warningsApart } from './join-apps';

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

  it('keeps a row that the engine made for settings apart', () => {
    const rows = joinAppActions([
      winget('sprocket', 'Sprocket.Suite'),
      { id: 'sprocket-settings', driver: 'manual', status: 'present', standsFor: 'apps.sprocket', mapping: { class: 'exact', moduleId: 'apps.sprocket' } },
    ], sprocketMaps);
    expect(rows).toHaveLength(2);
  });

  it('leaves a single entry as the engine sent it', () => {
    const only = winget('lathe', 'Vendor.Lathe');
    expect(joinAppActions([only], {})[0]).toBe(only);
  });

  it('keeps two different apps with one id apart', () => {
    const rows = joinAppActions([winget('editor', 'Example.Editor'), choco('editor', 'editor-addons')], {});
    expect(ids(rows)).toEqual([['editor'], ['editor']]);
  });
});

describe('the source and the version of a row', () => {
  it('names the other source of an entry, or else its package manager', () => {
    const rows = joinAppActions([
      winget('cog-cog', 'Cog.Cog', { otherSource: 'example-feed', version: '2.1' }),
      choco('cog', 'cog', { version: '2.0' }),
    ], {});
    expect(rows).toHaveLength(1);
    expect(sourcesOf(rows[0])).toEqual(['example-feed', 'Chocolatey']);
    expect(versionsOf(rows[0])).toEqual(['2.1', '2.0']);
  });

  it('names the package manager that the run uses here, not the one of the source system', () => {
    const row: ApplyAction = {
      id: 'lathe', ref: 'lathe', driver: 'nix', status: 'to_install', mapping: { sourceId: 'winget:Vendor.Lathe', class: 'exact' },
    };
    expect(sourcesOf(row)).toEqual(['Nix']);
  });

  it('names the version that the run would install, and none that the package manager ignores', () => {
    const ofRow = (rest: Partial<ApplyAction>) => versionsOf({ id: 'cog', ref: 'Cog.Cog', driver: 'winget', status: 'to_install', version: '2.1', ...rest });
    for (const driver of ['winget', 'chocolatey', 'brew']) expect(ofRow({ driver })).toEqual(['2.1']);
    expect(ofRow({ driver: 'nix' })).toEqual([]);
    expect(ofRow({ status: 'present' })).toEqual([]);
    expect(ofRow({ version: undefined })).toEqual([]);
    // An app that failed is still the one with this version.
    expect(ofRow({ status: 'failed' })).toEqual(['2.1']);
  });

  it('names a package manager that is not the usual one of this system, also when the name is the package', () => {
    const managers = (driver: string, onUnix: boolean, rest: Partial<ApplyAction> = {}) => unusualManagersOf({ id: 'tool', name: 'tool', ref: 'tool', driver, status: 'to_install', ...rest }, onUnix);
    expect([managers('chocolatey', false), managers('winget', false), managers('nix', true), managers('brew', true), managers('chocolatey', true)])
      .toEqual([['Chocolatey'], [], [], ['Homebrew'], ['Chocolatey']]);
    expect([managers('later', false), managers('manual', false), managers('chocolatey', false, { ref: null })]).toEqual([['later'], [], []]);
    // A row that joins two packages says both.
    const [joined] = joinAppActions([winget('cog-cog', 'Cog.Cog'), choco('cog', 'cog')], {});
    expect(unusualManagersOf(joined, false)).toEqual(['winget', 'Chocolatey']);
  });

  it('names the package unless the name is the package, or a winget package with spaces for its dots', () => {
    const packages = (name: string, driver: string, ref: string) => packagesOf({ id: 'browser', name, driver, ref, status: 'to_install' }, name);
    for (const [name, driver, ref] of [['Example Browser', 'winget', 'Example.Browser'], ['example.browser', 'winget', 'Example.Browser'], ['Tool', 'chocolatey', 'tool'], ['ripgrep', 'nix', 'ripgrep']]) {
      expect(packages(name, driver, ref)).toEqual([]);
    }
    for (const [name, driver, ref] of [
      ['Example Browser', 'chocolatey', 'example-browser'], ['Example Browser', 'chocolatey', 'example.browser'], ['Example Browser', 'winget', 'Example-Browser'],
      ['Example Browser', 'winget', 'ExampleBrowser'], ['Tool', 'nix', 'github:example/tools#tool'],
    ]) {
      expect(packages(name, driver, ref)).toEqual([ref]);
    }
  });

  it('names each package manager as a person knows it', () => {
    const named = (driver: string) => sourcesOf({ id: 'lathe', ref: 'lathe', driver, status: 'to_install' });
    expect(['nix', 'brew', 'flatpak', 'chocolatey', 'winget'].flatMap(named)).toEqual(['Nix', 'Homebrew', 'Flatpak', 'Chocolatey', 'winget']);
    // One that this app does not know keeps the engine's word.
    expect(named('later')).toEqual(['later']);
  });

  it('names no source for an app that is installed by hand', () => {
    expect(sourcesOf({ id: 'lathe', driver: 'manual', status: 'to_install' })).toEqual([]);
  });
});

describe('joinAppActions: two apps with one package', () => {
  const shared = (id: string, carriedBy?: string, over: Partial<ApplyAction> = {}) =>
    left(id, `winget:Example.${id}`, '', { reason: 'duplicate_package', mapping: { sourceId: `winget:Example.${id}`, class: 'lossy', reason: 'duplicate_package', carriedBy }, ...over });
  const paint = winget('paint', 'Example.Paint', { name: 'Paint' });

  it('are one row, with the name and the state of the one that brings it', () => {
    const [row, ...rest] = joinAppActions([shared('sketch', 'paint'), paint, winget('mail', 'Example.Mail')], {});
    expect(rest.map(({ id }) => id)).toEqual(['mail']);
    expect(row).toMatchObject({ id: 'paint', name: 'Paint', status: 'to_install', carried: [{ id: 'sketch' }] });
    // A run gets both ids, and a choice for the one is none for the other.
    expect(ids([row])).toEqual([['paint', 'sketch']]);
    expect(entriesOfApp(row).map(({ id }) => id)).toEqual(['paint']);
    expect(appOfSource(row, 'winget:Example.sketch').id).toBe('sketch');
    expect(appOfSource(row, 'winget:Example.Paint').id).toBe('paint');
  });

  it('are one row also when the second app has two sources', () => {
    const maps = { packageModuleMap: { 'winget:Example.sketch': ['apps.sketch'], 'chocolatey:sketch': ['apps.sketch'] } };
    const [row, ...rest] = joinAppActions([paint, shared('sketch', 'paint'), left('sketch-choco', 'chocolatey:sketch')], maps);
    expect(rest).toEqual([]);
    expect(ids([row])).toEqual([['paint', 'sketch', 'sketch-choco']]);
  });

  it('stay two rows when nothing brings the second one', () => {
    for (const carriedBy of [undefined, 'gone', 'sketch']) expect(joinAppActions([paint, shared('sketch', carriedBy)], {})).toHaveLength(2);
    // Each names the other, so neither brings anything.
    expect(joinAppActions([shared('a', 'b'), shared('b', 'a')], {})).toHaveLength(2);
  });

  it('get one event and one check', () => {
    const rows = joinAppActions([paint, shared('sketch', 'paint')], {});
    const event = (app: string, statusKey: AppEvent['statusKey'], reason?: string): AppEvent => ({ app, action: 'x', driver: 'winget', phase: 'apply', statusKey, reason });
    expect(joinAppEvents([event('Example.Paint', 'installed'), event('sketch', 'skipped', 'duplicate_package')], rows)).toMatchObject([{ app: 'Example.Paint', statusKey: 'installed' }]);
    const checks = { results: [{ type: 'app', id: 'paint', status: 'pass' }, { type: 'app', id: 'sketch', status: 'skipped', reason: 'duplicate_package' }], summary: { total: 2, pass: 1, fail: 0, skipped: 1 } } as unknown as EndstateVerifyData;
    expect(joinVerifyData(checks, rows)).toMatchObject({ results: [{ id: 'paint', status: 'pass' }], summary: { total: 1, pass: 1 } });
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

describe('namesakeSources', () => {
  const usual = choco('editor', 'editor', { name: 'Editor' });
  const other = choco('editor', 'editor-preview', { name: 'Editor', otherSource: 'https://feed.example.org' });
  const alone = winget('lathe', 'Vendor.Lathe', { name: 'Lathe' });

  it('says where an app comes from when another app has the same name', () => {
    const rows = [usual, other, alone];
    expect(rows.map(row => namesakeSources(row, rows))).toEqual([['Chocolatey'], ['https://feed.example.org'], []]);
  });

  it('says nothing for one id with two names, or when the sources do not tell the apps apart', () => {
    const renamed = [usual, { ...other, name: 'Editor add-ons' }];
    expect(namesakeSources(usual, renamed)).toEqual([]);
    const sameSource = [usual, { ...other, otherSource: undefined }];
    expect(namesakeSources(usual, sameSource)).toEqual([]);
  });
});

describe('rows that share an id', () => {
  const app = winget('editor', 'Example.Editor');
  const byHand = choco('editor', 'editor-addons', { status: 'skipped', reason: 'manual_required' });

  it('gives an event under the id to the entry that the plan skips, in any order', () => {
    for (const rows of [[app, byHand], [byHand, app]]) {
      const find = rowFinder(rows);
      expect(find({ app: 'Example.Editor', driver: 'winget' })).toBe(app);
      expect(find({ app: 'editor', driver: 'chocolatey' })).toBe(byHand);
      expect(find({ app: 'editor', driver: 'winget', ref: 'Example.Editor' })).toBe(app);

      const events = [event('editor', 'skipped', { driver: 'chocolatey' }), event('Example.Editor', 'to_install')];
      expect(events.map(one => rowsOfEvents(events, rows).get(one))).toEqual([byHand, app]);
    }
  });

  it('gives each of two skipped entries with one id its own event', () => {
    const rows = [byHand, choco('editor', 'editor-themes', { status: 'skipped', reason: 'manual_required' })];
    const events = [event('editor', 'skipped', { driver: 'chocolatey' }), event('editor', 'skipped', { driver: 'chocolatey' })];
    expect(events.map(one => rowsOfEvents(events, rows).get(one))).toEqual(rows);
  });

  it('keeps an id with a space at its end apart from the same id without it', () => {
    const rows = ['tools', 'tools '].map(id => ({ id, driver: 'manual', status: 'to_install' }));
    const events = rows.map(({ id }) => event(id, 'to_install', { driver: 'manual' }));
    expect(events.map(one => rowsOfEvents(events, rows).get(one))).toEqual(rows);
  });

  it('gives a program that waits for the setup its row by the package ref', () => {
    const waiting = winget('editor', 'Example.Editor', { status: 'skipped', reason: 'backend_unavailable' });
    const events = [event('Example.Editor', 'skipped', { reason: 'backend_unavailable' })];
    expect(rowsOfEvents(events, [waiting]).get(events[0])).toBe(waiting);
  });
});

describe('a rebuilt event', () => {
  const plain = choco('editor', 'editor', { name: 'Editor' });
  const other = choco('editor', 'example/editor', { name: 'Editor', otherSource: 'example/tools' });

  it('belongs to the entry with its id and its ref, whatever the state and the order', () => {
    for (const [first, second] of [[plain, other], [other, plain]]) {
      for (const failed of [first, second]) {
        const rows = [first, second].map((row): ApplyAction => ({ ...row, status: row === failed ? 'failed' : 'installed' }));
        const events = reconcileLiveActivity([], rows);
        const found = rowsOfEvents(events, rows);
        expect(events.map(event => [event.ref, found.get(event)])).toEqual(rows.map(row => [row.ref, row]));
        const find = rowFinder(rows);
        expect(events.map(find)).toEqual(rows);
      }
    }
  });

  it('takes the place of no row that is not an app', () => {
    const home = homeManagerRow({ status: 'configured' });
    const same = choco(home.app, 'example', { status: 'installed' });
    const rows = reconcileLiveActivity([home, { app: 'example', action: 'Installed', statusKey: 'installed', driver: 'chocolatey', timestamp: 1 }], [same]);
    expect(rows.map(row => [row.kind, row.app])).toEqual([['home-manager', home.app], [undefined, home.app]]);
  });
});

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

  it('gives each of two apps with one id its own check', () => {
    const twoEditors = joinAppActions([
      winget('editor', 'Example.Editor', { name: 'Editor' }), choco('editor', 'editor-addons', { name: 'Editor add-ons' }),
      winget('sprocket', 'Sprocket.Suite', { name: 'Sprocket' }), store('sprocket-store', '9ZZSPROCKET01'),
    ], sprocketMaps);
    const joined = joinVerifyData({
      summary: { total: 2, pass: 1, fail: 1 },
      results: [
        { type: 'app', id: 'editor', ref: 'Example.Editor', driver: 'winget', status: 'pass' },
        { type: 'app', id: 'editor', ref: 'editor-addons', driver: 'chocolatey', status: 'fail' },
      ],
    }, twoEditors);
    expect(joined.summary).toEqual({ total: 2, pass: 1, fail: 1 });
    expect(joined.results!.map(item => [item.name, item.status])).toEqual([['Editor', 'pass'], ['Editor add-ons', 'fail']]);
  });

  it('is left alone when no row joins anything', () => {
    expect(joinVerifyData(data, [winget('lathe', 'Vendor.Lathe')])).toBe(data);
  });
});

describe('warningsApart', () => {
  const twice = (ref: string) => ({ code: 'possible_duplicate', message: 'Listed twice.', driver: 'chocolatey', ref });
  const other = { code: 'pinned_version_kept', message: 'Kept.', driver: 'chocolatey', ref: 'cog' };
  const rows = joinAppActions([winget('cog-cog', 'Cog.Cog'), choco('cog', 'cog'), winget('lamp', 'Maker.Lamp', { name: 'Lamp' }), choco('lamp-c', 'lamp', { name: 'Lamp' })], {});

  it('says nothing of an app that is there twice when the list has it once', () => {
    expect(warningsApart([twice('cog'), other], rows)).toEqual([other]);
  });

  it('keeps it for two rows, and for a package that no row has', () => {
    expect(rows).toHaveLength(3);
    expect(warningsApart([twice('lamp'), twice('gone')], rows)).toEqual([twice('lamp'), twice('gone')]);
    expect(warningsApart(undefined, rows)).toBeUndefined();
  });
});
