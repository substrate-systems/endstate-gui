import { describe, expect, it } from 'vitest';
import { choose, fakeLook } from '@/test/fake-look';
import type { FakeModule, FakeSetup } from '@/test/fake-setup-engine';
import type { ApplyAction, ConfigResolution, EndstateApplyData, PortableSettingResult, StayingItem } from '@/types';
import { isUnverified, moduleNamesOf, needsModuleNames, settingsRows, tickSettings, withoutRestore } from './setup-settings';
import type { SetupAnswer } from './setup-look';

const app = (id: string, rest: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `Example.${id}`, driver: 'winget', status: 'present', ...rest });
const set = (moduleId: string, fields: Partial<ConfigResolution> = {}) => ({ moduleId, captureId: moduleId, resolution: 'direct', status: 'planned', reason: null, ...fields }) as ConfigResolution;
const preference = (moduleId: string, fields: Partial<PortableSettingResult> = {}): PortableSettingResult => ({ id: `${moduleId}.theme`, appId: '', moduleId, class: 'exact', status: 'planned', ...fields });
const answerOf = (rest: Partial<SetupAnswer>): SetupAnswer => ({ manifestHash: 'a', networkPaths: [], ownWord: '_manifest', runningOnUnix: false, actions: [app('notes')], configModuleMap: { 'Example.notes': 'apps.notes' }, ...rest });
const on = (setup: FakeSetup, person: Parameters<typeof choose>[1] = {}) => {
  const look = fakeLook(setup);
  return settingsRows(look.answer, choose(look, { restores: true, ...person }));
};
const rowOf = (answer: Partial<SetupAnswer>) => settingsRows(answerOf(answer), { apps: new Map(), settings: {}, restores: true })[0];

describe('the rows of settings', () => {
  it('are the modules that the engine has a row for, in its order, and no other', () => {
    const own = [{ type: 'copy', target: '/etc/demo' }, { type: 'config-set', claimedModule: 'apps.unlisted' }];
    const modules: FakeModule[] = [
      { id: 'apps.paint', name: 'Paint', entries: [{ type: 'copy' }, { type: 'copy' }] }, { id: 'apps.notes', name: 'Notes', owners: ['notes'] }, { id: 'apps.chat', name: 'Chat', settings: [{ id: 'chat.theme' }] },
    ];
    expect(on({ apps: [app('notes')], modules, own }).map(({ id, displayName, entries, captures, preferences }) => [id, displayName, entries, captures.length, preferences.length]))
      .toEqual([['apps.paint', 'Paint', 2, 1, 0], ['apps.notes', 'Notes', 0, 1, 0], ['apps.unlisted', 'Unknown settings', 0, 1, 0], ['apps.chat', 'Chat', 0, 0, 1]]);
    expect(settingsRows(null, { apps: new Map(), settings: {}, restores: true })).toEqual([]);
  });

  it('are none for files that the catalogue does not confirm, because the box of the own part decides them', () => {
    const claims = (type: string) => answerOf({ actions: [], configResolutions: [set('apps.old')], restoreEntries: [{ type, target: '/home/user/.old', claimedModule: 'apps.old' }] });
    const rows = (answer: SetupAnswer) => settingsRows(answer, { apps: new Map(), settings: {}, restores: true }).map(({ id, ticked, why }) => [id, ticked, why]);
    expect(rows(claims('copy'))).toEqual([]);
    // A saved set is no part of the setup itself, and an app that nobody knows has no place for it.
    expect(rows({ ...claims('config-set'), configResolutions: [] })).toEqual([['apps.old', false, 'This version of Endstate does not know them. The setup calls them “apps.old”.']]);
    // The engine says that it found no app for it. An app that the run installs is another one.
    expect(rows({ ...claims('config-set'), actions: [app('notes')], configResolutions: [{ ...set('apps.old'), status: 'skipped', reason: 'target_not_detected' }] })).toEqual([['apps.old', false, 'This version of Endstate does not know them. The setup calls them “apps.old”.']]);
    expect(rows({ ...claims('copy'), restoreEntries: [...claims('copy').restoreEntries!, { type: 'copy', module: 'apps.old' }] })).toEqual([['apps.old', true, undefined]]);
  });

  it('are one for a module, however the engine writes its id', () => {
    expect(settingsRows(answerOf({ configResolutions: [set('notes')], restoreEntries: [{ type: 'copy', module: 'apps.notes' }] }), { apps: new Map(), settings: {}, restores: true })).toHaveLength(1);
  });

  it('start with a tick for the settings of apps, and with none for those of the computer', () => {
    const rows = on({ apps: [app('notes')], modules: [{ id: 'apps.notes', owners: ['notes'] }, { id: 'desktop.clock' }, { id: 'windows-settings.explorer' }] });
    expect(rows.map(({ id, ticked, why }) => [id, ticked, why])).toEqual([['apps.notes', true, undefined], ['desktop.clock', false, undefined], ['windows-settings.explorer', false, undefined]]);
  });
});

/** What the engine says of settings that no run can bring back, and what of others. */
const LOST = [
  'ambiguous_generation', 'catalog_module_missing', 'config_set_missing', 'downgrade_unsupported', 'migration_path_missing', 'payload_integrity_failed', 'platform_mapping_missing',
  'settings_strategy_unavailable', 'source_generation_unknown', 'staging_validation_failed', 'target_detection_failed', 'target_not_detected', 'target_validation_failed', 'unknown_generation',
  'unsupported_module_schema', 'setting_unavailable', 'setting_owner_unavailable', 'handler_unavailable', 'invalid_setting', 'choose_playback_device', 'playback_unavailable',
  'app_version_unsupported', 'recovery_required', 'a_later_reason',
];
const COMES = ['app_migration_pending', 'not_checked', 'already_up_to_date', 'ambiguous_target_instance', 'app_running', 'process_observation_failed', 'target_collision', 'conflicting_handlers'];

describe('settings that cannot come', () => {
  it.each(LOST)('have no box and say why: %s', (reason) => {
    for (const status of ['skipped', 'failed'] as const) {
      const [ofSet, ofPreference] = [rowOf({ configResolutions: [set('apps.notes', { status, reason })] }), rowOf({ settings: [preference('apps.notes', { status, reason })] })];
      for (const { why, ticked } of [ofSet, ofPreference]) expect([ticked, why]).toEqual([false, expect.stringMatching(/^[A-Z].+\.$/)]);
      expect(ofSet.why).not.toContain('_');
    }
  });

  it.each(COMES)('are not those that a run can bring all the same: %s', (reason) => {
    expect(rowOf({ configResolutions: [set('apps.notes', { status: 'skipped', reason })] })).toMatchObject({ ticked: true });
  });

  it('have the name of their app only as another way to write their ID', () => {
    const nameOf = (id: string, name: string) => rowOf({ actions: [{ id: 'x', name, status: 'to_install' }] as never, settings: [preference(id, { status: 'planned' })] }).displayName;
    expect(nameOf('apps.officesuite', 'OfficeSuite')).toBe('OfficeSuite');
    expect(nameOf('apps.office-suite', 'Office Suite 7')).toBe('Office Suite');
    expect(nameOf('apps.officesuite', 'Harmless')).toBe('Officesuite');
    expect(nameOf('apps.officesuite', 'officesuite')).toBe('Officesuite');
  });

  it('say it in plain words, also without a reason', () => {
    expect(rowOf({ configResolutions: [set('apps.notes', { resolution: 'incompatible', status: 'skipped', message: 'The instance has another generation.' })] }).why).toBe('These settings do not fit this computer.');
    const message = 'Settings of apps.chat, apps.notes have no restore entries for linux and are not restored';
    const warnings = [{ code: 'config_not_carried', message }];
    expect(rowOf({ restoreEntries: [{ type: 'copy', module: 'apps.notes' }], warnings }).why).toBe('These settings are not carried to this system.');
    expect(rowOf({ restoreEntries: [{ type: 'copy', module: 'apps.notes-classic' }], warnings }).why).toBeUndefined();
    // A field goes before the sentence.
    expect(rowOf({ restoreEntries: [{ type: 'copy', module: 'apps.notes' }], warnings: [{ ...warnings[0], moduleId: 'apps.chat' }] }).why).toBeUndefined();
    expect(rowOf({ restoreEntries: [{ type: 'copy', module: 'apps.notes' }], warnings: [{ code: 'config_not_carried', moduleId: 'apps.notes', message: 'Some settings stay.' }] }).why).toBe('These settings are not carried to this system.');
  });

  describe('because they stay in the save', () => {
    const stay = (path: string, rest: Partial<StayingItem> = {}): StayingItem => ({ moduleId: 'apps.notes', path: `configs/notes/${path}`, reason: 'no_place_on_this_system', message: 'Endstate knows no place on Linux for this setting of Notes.', ...rest });
    const again = { reason: 'save_again', message: 'Make a new save on the old computer.' };

    it('have a row with each reason once, and no box', () => {
      const row = rowOf({ staying: [stay('a.xml'), stay('b.xml'), stay('c.xml', again)] });
      expect(row).toMatchObject({ id: 'apps.notes', works: false, ticked: false, why: 'Endstate knows no place on Linux for this setting of Notes. Make a new save on the old computer.' });
      expect(row.stays).toBeUndefined();
    });

    it('keep their box when a part of them comes, and say what stays', () => {
      for (const comes of [{ restoreEntries: [{ type: 'copy', module: 'apps.notes' }] }, { settings: [preference('apps.notes')] }, { configResolutions: [set('apps.notes')] }]) {
        expect(rowOf({ ...comes, staying: [stay('a.xml')] })).toMatchObject({ works: true, ticked: true, stays: 'Endstate knows no place on Linux for this setting of Notes.' });
        expect(rowOf({ ...comes, staying: [] }).stays).toBeUndefined();
      }
    });

    it('say it beside the reason of a preference that does not come either', () => {
      expect(rowOf({ settings: [preference('apps.notes', { status: 'skipped', reason: 'setting_unavailable', message: 'The app has no such setting.' })], staying: [stay('a.xml', again)] }).why).toMatch(/\. Make a new save on the old computer\.$/);
    });

    it('take the word of the list, and not of a sentence', () => {
      const warnings = [{ code: 'config_not_carried', message: 'Settings of apps.notes have no restore entries for linux and are not restored' }];
      expect(rowOf({ restoreEntries: [{ type: 'copy', module: 'apps.notes' }], warnings, staying: [] }).why).toBeUndefined();
    });

    it('are no row for an entry of the setup itself', () => {
      expect(settingsRows(answerOf({ staying: [stay('x', { moduleId: undefined })] }), { apps: new Map(), settings: {}, restores: true })).toEqual([]);
    });
  });

  it('are the whole row only when none of its parts can come', () => {
    const lost = { status: 'skipped', reason: 'setting_unavailable' } as const;
    expect(rowOf({ configResolutions: [set('apps.notes', lost), set('apps.notes', { captureId: 'other' })] }).why).toBeUndefined();
    expect(rowOf({ settings: [preference('apps.notes', lost), preference('apps.notes', { id: 'notes.font' })] }).why).toBeUndefined();
    expect(rowOf({ settings: [preference('apps.notes', lost)], restoreEntries: [{ type: 'copy', module: 'apps.notes' }] }).why).toBeUndefined();
    expect(rowOf({ settings: [preference('apps.notes', lost)], configResolutions: [set('apps.notes', { status: 'skipped', reason: 'migration_path_missing' })] }).why).toBeTruthy();
  });

  it('come when the run gets their app first', () => {
    const whyOf = (status: string, reason: string, app_: Partial<ApplyAction>, rest: Partial<ConfigResolution> = {}, code = 'backend_setup_required') =>
      rowOf({ actions: [app('notes', app_), app('chat', { status: 'to_install' })], warnings: [{ code, message: '' }], configResolutions: [set('apps.notes', { status: status as 'skipped', reason, ...rest })] }).why;
    const [arrives, waits] = [{ status: 'to_install' }, { status: 'skipped', reason: 'backend_unavailable' }];
    for (const reason of ['target_not_detected', 'handler_unavailable']) {
      expect(whyOf('skipped', reason, arrives)).toBeUndefined();
      expect(whyOf('skipped', reason, waits)).toBeUndefined();
      expect(whyOf('skipped', reason, {})).toBeTruthy();
    }
    expect(whyOf('skipped', 'target_detection_failed', waits)).toBeUndefined();
    expect(whyOf('skipped', 'target_detection_failed', arrives)).toBeTruthy();
    // Only the person can do this setup, in a terminal, so no run gets the app before that.
    for (const reason of ['target_not_detected', 'handler_unavailable', 'target_detection_failed']) {
      expect(whyOf('skipped', reason, waits, {}, 'backend_setup_manual')).toBe('Its app needs the one-time setup first.');
    }
    // The engine has looked at the plan already for settings that it cannot compare.
    expect(whyOf('skipped', 'target_not_detected', arrives, { resolution: 'legacy_unverified' })).toBeTruthy();
    // It does not count an app that comes after the one-time setup, as on a computer that has no package manager for it yet.
    expect(whyOf('skipped', 'target_not_detected', waits, { resolution: 'legacy_unverified' })).toBeUndefined();
  });

  it('are those whose id a list cannot carry, or that have the name of another thing in it', () => {
    for (const id of ['apps.notes,_manifest', ' apps.notes', '_manifest', 'apps notes', '-apps.notes', 'apps.notes\n']) expect(rowOf({ configResolutions: [set(id)] })).toMatchObject({ ticked: false, why: 'Its “id” in the setup file is unclear.' });
  });
});

describe('the settings of an app that the person leaves out', () => {
  const modules = [{ id: 'apps.notes', name: 'Notes', owners: ['notes'] }, { id: 'desktop.clock', name: 'Clock' }];
  const missing: FakeSetup = { apps: [app('notes', { status: 'to_install' }), app('player')], modules };

  it('say so, and are as they were when the app is ticked again', () => {
    const look = fakeLook(missing);
    const states = (person: Parameters<typeof choose>[1]) => settingsRows(look.answer, choose(look, { restores: true, ...person })).map(({ ticked, why }) => [ticked, why]);
    const from = tickSettings(choose(look, { restores: true }), settingsRows(look.answer, choose(look, { restores: true })), ['apps.notes', 'desktop.clock']);
    const left = choose(look, { from, restores: true, untick: ['notes'] });
    expect(states({ from: left })).toEqual([[false, 'Its app is not ticked.'], [true, undefined]]);
    // The choice of other settings meanwhile is no choice about these.
    const other = tickSettings(left, settingsRows(look.answer, left), []);
    expect(states({ from: other, tick: ['notes'] })).toEqual([[true, undefined], [false, undefined]]);
  });

  it('keep their box when the app is here', () => {
    expect(on({ ...missing, apps: [app('notes'), app('player')] }, { untick: ['notes'] })[0]).toMatchObject({ ticked: true });
  });
});

describe('the choice of settings', () => {
  it('stays off after the person took the restore back, and comes without what changes the computer', () => {
    const look = fakeLook({ apps: [app('notes'), app('chat')], modules: [{ id: 'apps.notes', owners: ['notes'] }, { id: 'apps.chat', owners: ['chat'] }, { id: 'desktop.clock' }], own: [{ type: 'copy' }] });
    const back = withoutRestore(choose(look, { restores: true, own: true, settings: { chat: false, 'desktop.clock': true } }));
    expect([back.restores, back.own, back.settings]).toEqual([false, undefined, { chat: false }]);
  });

  it('knows which of them nobody can compare with the app here', () => {
    const unverified = set('apps.notes', { resolution: 'legacy_unverified' });
    expect(isUnverified([set('apps.chat'), unverified])).toBe(true);
    expect(isUnverified([set('apps.chat'), { ...unverified, status: 'failed' }])).toBe(false);
  });
});

describe('the name of settings', () => {
  const listed = (...modules: string[]) => modules.map(id => ({ id, displayName: `Name of ${id}` }));

  it('makes the app look into the file only for a text that can name settings without a row', () => {
    expect(needsModuleNames({ warnings: [{ code: 'config_not_carried', message: 'Some settings stay.' }] })).toBe(true);
    expect(needsModuleNames({ warnings: [{ code: 'possible_duplicate', message: 'Two entries.' }] })).toBe(false);
    expect(needsModuleNames({})).toBe(false);
  });

  it('is the one of the engine’s list, then one from the ID, and never the one that the file gives', () => {
    const inspection = { settingsApps: [{ id: 'notes', displayName: 'Notes from the file', moduleIds: ['apps.notes', 'apps.chat'] }] } as unknown as Parameters<typeof moduleNamesOf>[1];
    expect(moduleNamesOf({ restoreModulesAvailable: [...listed('apps.notes'), { id: 'apps.gone', displayName: 'apps.gone' }] } as EndstateApplyData, inspection))
      .toEqual({ notes: 'Name of apps.notes', chat: 'Chat' });
  });

  it('is never an ID, also when the engine gives none', () => {
    const configResolutions = [set('desktop.gnome-clock-show-date'), set('apps.example-editor'), set('windows-settings.explorer')];
    expect(settingsRows(answerOf({ configResolutions }), { apps: new Map(), settings: {}, restores: true }).map(({ displayName }) => displayName)).toEqual(['Gnome Clock Show Date', 'Example Editor', 'Explorer']);
  });

  it('is no text of the setup beside a tick, whatever the setup calls the app', () => {
    const called = `Notes${'\u2800'.repeat(300)}`;
    const actions = [
      { ...app('console', { name: called }), mapping: { moduleId: 'apps.demo-console' } },
      app('demo-console', { name: called }),
    ] as unknown as SetupAnswer['actions'];
    const settings = [{ id: 'wrap', appId: 'console', moduleId: 'apps.demo-console', class: 'exact', status: 'planned' }] as unknown as SetupAnswer['settings'];
    for (const rest of [{ configResolutions: [set('apps.demo-console')] }, { settings }, { restoreEntries: [{ type: 'config-set', module: 'apps.demo-console' }] }]) {
      expect(settingsRows(answerOf({ actions, ...rest }), { apps: new Map(), settings: {}, restores: true }).map(({ displayName }) => displayName)).toEqual(['Demo Console']);
    }
  });
});
