import { describe, expect, it } from 'vitest';
import type { ConfigResolution, EndstateApplyData, ProfileInspectionData } from '@/types';
import { changeSettingsChoice, chosenSettings, isUnverified, moduleNamesFromInspection, needsModuleNames, settingsNamed, settingsOffered } from './setup-settings';

interface Previews { apply: { data: EndstateApplyData }; restore: { data: EndstateApplyData } }
interface Answers extends Previews { inspect: ProfileInspectionData; beforeSetup?: Previews; skipped?: Previews }

const FILES = import.meta.glob<{ default: Answers }>('../test/engine-answers/*/answers.json', { eager: true });
const answers = Object.fromEntries(Object.entries(FILES).map(([path, file]) => [path.split('/').slice(-2)[0], file.default]));
const ids = (answer: EndstateApplyData) => settingsOffered(answer).map(module => module.id).sort();
const byDefault = (answer: EndstateApplyData) => chosenSettings(answer, {}).sort();

const row = (moduleId: string, fields: Partial<ConfigResolution>) => ({ moduleId, resolution: 'direct', status: 'planned', reason: null, ...fields }) as ConfigResolution;
const listed = (...modules: string[]) => modules.map(id => ({ id, displayName: `Name of ${id}` }));

describe('the settings that a setup offers', () => {
  // What the engine that this app ships answers on Linux: before the settings are asked for, and after.
  it.each([
    ['windows-settings', ['apps.vscodium'], ['apps.vscodium']],
    ['windows-settings-by-version', [], []],
    ['windows-no-settings', [], []],
    // A file of before the engine wrote the system into it. The engine lists Poetry and says in a warning that it does not come.
    ['windows-settings-older', ['apps.aria2', 'apps.vscodium'], ['apps.aria2', 'apps.vscodium']],
    ['linux-source-list', [], []],
    ['linux-settings', ['apps.aria2', 'apps.conda', 'apps.vscodium'], ['apps.aria2', 'apps.conda', 'apps.vscodium']],
    ['linux-settings-by-version', ['apps.poetry', 'apps.ripgrep'], ['apps.ripgrep']],
  ])('are those that the engine can bring back, for %s', (name, before, after) => {
    const { apply, restore } = answers[name];
    expect(ids(apply.data)).toEqual(before);
    expect(ids(restore.data)).toEqual(after);
    expect(byDefault(restore.data)).toEqual(after);
  });

  it('has a recording in which the engine lists settings that it does not carry', () => {
    const { data } = answers['windows-settings-older'].restore;
    expect(data.restoreModulesAvailable?.map(module => module.id)).toEqual(['apps.poetry']);
    expect(data.warnings?.map(warning => warning.message).join()).toContain('apps.poetry');
  });

  it('leave out the settings of an app that the person skips', () => {
    const { apply, restore } = answers['windows-settings-older'].skipped!;
    expect(ids(apply.data)).toEqual(['apps.aria2']);
    expect(ids(restore.data)).toEqual(['apps.aria2']);
  });

  // Without nix the engine cannot look for an app of it. The run sets nix up, installs the app and then looks again.
  it.each([
    ['linux-settings', ['apps.aria2', 'apps.conda', 'apps.vscodium']],
    ['linux-settings-by-version', ['apps.poetry', 'apps.ripgrep']],
  ])('are the same while the apps wait for the one-time setup, for %s', (name, all) => {
    const { apply, restore } = answers[name].beforeSetup!;
    expect(ids(apply.data)).toEqual(all);
    expect(byDefault(restore.data)).toEqual(all);
  });

  it('are not those that the engine could not look for, unless their own app waits for the one-time setup', () => {
    const lost = { resolution: 'unknown', status: 'skipped', reason: 'target_detection_failed' } as const;
    const configResolutions = [row('apps.notes', lost), row('apps.paint', lost), row('desktop.gnome-clock-show-date', lost)];
    const waits = { id: 'paint', status: 'skipped', reason: 'backend_unavailable' };
    expect(settingsOffered({ configResolutions, actions: [{ id: 'notes', status: 'present' }] })).toEqual([]);
    // Settings of the desktop wait for no package, and Notes is here already.
    expect(settingsOffered({ configResolutions, actions: [{ id: 'notes', status: 'present' }, waits] }).map(module => module.id)).toEqual(['apps.paint']);
  });

  it.each([
    ['a row that says the versions do not fit', { configResolutions: [row('apps.notes', { resolution: 'incompatible', status: 'skipped', reason: 'migration_path_missing' })] }],
    ['a row that says the app is not here', { configResolutions: [row('apps.notes', { resolution: 'legacy_unverified', status: 'skipped', reason: 'target_not_detected' })] }],
    ['a row that says the choices leave it out', { configResolutions: [row('apps.notes', { status: 'skipped', reason: 'restore_filtered' })] }],
    ['a row that failed', { configResolutions: [row('apps.notes', { status: 'failed', reason: 'payload_integrity_failed' })] }],
    ['a reason that is new to the app', { configResolutions: [row('apps.notes', { status: 'skipped', reason: 'some_new_reason' as ConfigResolution['reason'] })] }],
    ['a warning that names it', { warnings: [{ code: 'config_not_carried', message: 'Settings of apps.chat, apps.notes have no restore entries for linux and are not restored' }] }],
    ['a warning about its module', { warnings: [{ code: 'config_not_carried', message: 'These settings stay', moduleId: 'apps.notes' }] }],
  ])('are not in the offer because the engine lists them: %s wins', (_, answer) => {
    expect(settingsOffered({ restoreModulesAvailable: listed('apps.notes'), ...answer })).toEqual([]);
    expect(chosenSettings({ restoreModulesAvailable: listed('apps.notes'), ...answer }, { notes: true })).toEqual([]);
  });

  it('are still those whose name only starts like one in a warning', () => {
    const warnings = [{ code: 'config_not_carried', message: 'Settings of apps.notes-classic have no restore entries for linux and are not restored' }];
    expect(ids({ restoreModulesAvailable: listed('apps.notes', 'apps.notes-classic'), warnings } as unknown as EndstateApplyData)).toEqual(['apps.notes']);
  });

  it('have one entry however the engine writes the id', () => {
    expect(settingsOffered({ restoreModulesAvailable: [{ id: 'notes', displayName: 'Notes' }], configResolutions: [row('apps.notes', {})] })).toEqual([{ id: 'notes', displayName: 'Notes' }]);
  });
});

describe('the name of settings', () => {
  it('is the one that the engine gives in its look into the file', () => {
    const { restore, inspect } = answers['linux-settings'];
    const names = settingsNamed({ ...restore.data, moduleNames: moduleNamesFromInspection(inspect) });
    expect(Object.fromEntries(names.map(module => [module.id, module.displayName]))).toEqual({ 'apps.vscodium': 'VSCodium', 'apps.conda': 'conda (Miniconda)', 'apps.aria2': 'aria2' });
  });

  it('is asked for only when the engine leaves one out', () => {
    expect(needsModuleNames(answers['linux-settings'].restore.data)).toBe(true);
    expect(needsModuleNames(answers['windows-settings-older'].restore.data)).toBe(true);
    expect(needsModuleNames(answers['windows-no-settings'].restore.data)).toBe(false);
    expect(needsModuleNames({ restoreModulesAvailable: listed('apps.notes'), configResolutions: [row('apps.notes', {})] })).toBe(false);
  });

  it('is never an ID, also when the engine gives none', () => {
    const configResolutions = [row('desktop.gnome-clock-show-date', {}), row('apps.example-editor', {}), row('apps.gone', { resolution: 'incompatible', status: 'skipped' })];
    expect(settingsNamed({ configResolutions, restoreModulesAvailable: [{ id: 'windows-settings.explorer', displayName: 'windows-settings.explorer' }] }).map(module => module.displayName))
      .toEqual(['Explorer', 'Gnome clock show date', 'Example editor', 'Gone']);
  });
});

describe('the choice of settings', () => {
  const answer = {
    restoreModulesAvailable: listed('apps.notes', 'apps.paint', 'apps.chat', 'apps.player', 'desktop.clock'),
    configResolutions: [
      row('apps.notes', { resolution: 'legacy_unverified' }),
      row('apps.paint', { resolution: 'legacy_unverified', status: 'skipped', reason: 'target_not_detected' }),
      row('apps.chat', { status: 'skipped', reason: 'target_not_detected' }),
      row('desktop.clock', {}),
    ],
  };

  it('starts with the settings of apps, also unverified ones, and with none that change the computer or cannot come', () => {
    expect(chosenSettings(answer, {})).toEqual(['apps.notes', 'apps.chat', 'apps.player']);
    expect(isUnverified(answer.configResolutions)).toBe(true);
    expect(isUnverified(answer.configResolutions.slice(2))).toBe(false);
  });

  it('remembers what the person changed, also for settings that are away for a while', () => {
    const choice = changeSettingsChoice({}, answer, ['apps.notes', 'apps.player', 'desktop.clock']);
    expect(chosenSettings(answer, choice)).toEqual(['apps.notes', 'apps.player', 'desktop.clock']);
    const without = { ...answer, restoreModulesAvailable: listed('apps.notes'), configResolutions: [row('apps.notes', {})] };
    expect(chosenSettings(without, changeSettingsChoice(choice, without, []))).toEqual([]);
    expect(chosenSettings(answer, changeSettingsChoice(choice, without, []))).toEqual(['apps.player', 'desktop.clock']);
  });
});
