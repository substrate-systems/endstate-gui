import { describe, expect, it } from 'vitest';
import { claimedAppNames, describeEntry, offeredModules, plainRestoreWarnings, rowsOutsideAppSettings } from './restore-entries';

const own = { type: 'copy', target: '/home/user/note', source: './own/note', selected: false };
const claimed = { type: 'copy', target: '/home/user/.demo/sites.xml', source: './configs/demo/sites.xml', claimedModule: 'apps.demo', selected: false };
const confirmed = { type: 'copy', target: '/home/user/.demo/layout.xml', module: 'apps.demo', selected: true };

describe('offeredModules', () => {
  const listed = [{ id: 'apps.demo', displayName: 'Demo Editor', entryCount: 2 }];
  const set = { type: 'config-set', source: './configs/capture-1', captureId: 'capture-1', module: 'apps.console', selected: true };

  it('adds an app that has only captured sets, once', () => {
    expect(offeredModules({ restoreModulesAvailable: listed, restoreEntries: [confirmed, set, { ...set, captureId: 'capture-2' }] }))
      .toEqual([...listed, { id: 'apps.console', displayName: 'Console' }]);
  });

  it('names a captured set after its module, never with a text of the setup', () => {
    const actions = [{ id: 'console', ref: 'Vendor.Console', name: `Notes${'\u2800'.repeat(300)}democonsole`, status: 'to_install' }];
    const data = { restoreEntries: [{ ...set, module: 'apps.demo-console' }], actions, configModuleMap: { 'Vendor.Console': 'apps.demo-console' } };
    expect(offeredModules(data)![0].displayName).toBe('Demo Console');
    expect(offeredModules({ restoreEntries: [{ ...set, module: 'desktop.clock-date' }] })![0].displayName).toBe('Clock Date');
  });

  it('keeps the list of the engine when no set is missing in it', () => {
    expect(offeredModules({ restoreModulesAvailable: listed, restoreEntries: [{ ...set, module: 'apps.demo' }] })).toBe(listed);
    expect(offeredModules({ restoreModulesAvailable: listed })).toBe(listed);
    expect(offeredModules(undefined)).toBeUndefined();
  });

  it('offers no set that the engine does not confirm, and no text that is no module id', () => {
    expect(offeredModules({ restoreEntries: [{ ...set, module: undefined, claimedModule: 'apps.console' }, { ...set, module: '_manifest' }, claimed, own] })).toBeUndefined();
  });
});

describe('rowsOutsideAppSettings', () => {
  it('keeps the rows that no filter of modules brings', () => {
    expect(rowsOutsideAppSettings([own, claimed, confirmed, { type: 'config-set', claimedModule: 'apps.other' }])).toEqual([own, claimed]);
    expect(rowsOutsideAppSettings(undefined)).toEqual([]);
  });
});

describe('claimedAppNames', () => {
  it('names each app once, by its display name when there is one', () => {
    expect(claimedAppNames([claimed, claimed, own, { ...claimed, claimedModule: 'apps.other' }], { 'apps.demo': 'Demo Editor' }))
      .toEqual(['Demo Editor', 'other']);
  });

  it('keeps a name from the setup on one line', () => {
    expect(claimedAppNames([claimed], { 'apps.demo': 'Demo\n\u202EEditor' })).toEqual(['Demo Editor']);
    expect(claimedAppNames([{ ...claimed, claimedModule: 'apps.de\nmo' }], {})).toEqual(['de mo']);
  });
});

describe('describeEntry', () => {
  it.each([
    [own, '/home/user/note', []],
    [{ ...own, folder: true }, '/home/user/note', ['The whole folder']],
    [{ type: 'delete-glob', target: '/home/user/cache', pattern: '*.tmp' }, '/home/user/cache', ['Deletes files: *.tmp']],
    [{ type: 'registry-set', target: 'HKCU\\Software\\Demo\\Mode', data: '1' }, 'HKCU\\Software\\Demo\\Mode', ['Windows setting. New value: 1']],
    [{ type: 'registry-import', target: 'HKCU\\Software\\Demo', source: './own/demo.reg' }, 'HKCU\\Software\\Demo', ['Windows settings from a file. This list does not name them']],
    [{ type: 'home-manager', source: './flake' }, './flake', ['Home Manager configuration. It replaces the one you use now, and Undo does not bring it back']],
    [{ ...own, source: '../elsewhere/note' }, '/home/user/note', ['Copies from outside this setup: ../elsewhere/note']],
    [{ ...own, source: 'D:\\note' }, '/home/user/note', ['Copies from outside this setup: D:\\note']],
    [{ ...own, sourceLeadsTo: '/elsewhere/note' }, '/home/user/note', ['Copies from outside this setup: /elsewhere/note']],
    [{ type: 'home-manager', source: './flake', sourceLeadsTo: '/elsewhere/flake' }, '/elsewhere/flake', ['Home Manager configuration. It replaces the one you use now, and Undo does not bring it back']],
    [{ ...own, otherTarget: '/home/user/other' }, '/home/user/note', ['Or: /home/user/other']],
    [{ type: 'something-new', target: '/home/user/x' }, '/home/user/x', ['Type: something-new']],
    [{ type: 'copy' }, 'Unknown place', []],
    [{ ...own, target: '/home/user/\n\u202Enote' }, '/home/user/ note', []],
  ])('says where %o writes and what else to know', (row, place, notes) => {
    expect(describeEntry(row)).toEqual({ place, notes });
  });
});

describe('plainRestoreWarnings', () => {
  const other = { code: 'config_not_carried', message: 'Settings of apps.other stay.' };
  const engine = {
    code: 'restore_entries_not_selected',
    message: '--restore-filter leaves out restore entries that belong to no module of the catalogue: 1. They name apps.demo. Add _manifest to the filter to restore them as well.',
  };

  it('says without command-line words which files stayed behind and what to do', () => {
    const [plain, same] = plainRestoreWarnings([engine, other], [claimed, confirmed], { 'apps.demo': 'Demo Editor' })!;
    expect(plain.code).toBe(engine.code);
    expect(plain.message).toBe('Some files of this setup were not restored (Demo Editor), because the box “Restore these too” was not ticked. To restore them, set up again and tick it.');
    expect(same).toBe(other);
  });

  // Engines after 2.38 also use the code for settings that they hold back on purpose, with the module.
  it('keeps a warning about one module word for word, and offers no tick for its files', () => {
    const withheld = { ...engine, moduleId: 'apps.demo', message: 'This run does not restore these settings of Demo Editor. The list of sites would replace the list on this computer.' };
    const [same, plain] = plainRestoreWarnings([withheld, engine], [claimed, { ...claimed, claimedModule: 'apps.other' }], { 'apps.demo': 'Demo Editor' })!;
    expect(same).toBe(withheld);
    expect(plain.message).toMatch(/^Some files of this setup were not restored \(other\), because/);
  });

  it('names an app that another kind of warning is about', () => {
    const version = { code: 'app_version_unsupported', message: 'The version of Demo Editor is not supported.', moduleId: 'apps.demo' };
    expect(plainRestoreWarnings([version, engine], [claimed], { 'apps.demo': 'Demo Editor' })![1].message)
      .toMatch(/^Some files of this setup were not restored \(Demo Editor\), because/);
  });

  it('gives no command-line advice for a captured set that this engine does not know', () => {
    const only = { code: 'only_settings_left_out', moduleId: 'apps.invented', message: 'Add apps.invented to --only to bring them too.' };
    const rows = [{ type: 'config-set', claimedModule: 'apps.invented', selected: false }];
    expect(plainRestoreWarnings([only], rows, {})![0].message)
      .toBe('This version of Endstate does not know the settings of invented in this setup. They stay in the setup.');
    expect(plainRestoreWarnings([only], [], {})![0]).toBe(only);
  });

  it('names no app for files that name none', () => {
    expect(plainRestoreWarnings([engine], [own], {})![0].message).toMatch(/^Some files of this setup were not restored, because/);
    expect(plainRestoreWarnings(undefined, [own], {})).toBeUndefined();
  });
});
