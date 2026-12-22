import { describe, expect, it } from 'vitest';
import type { ConfigResolution, EndstateApplyData } from '@/types';
import { defaultModules, isUnverified, settingsOffered } from './setup-settings';

interface Answers { apply: { data: EndstateApplyData }; restore: { data: EndstateApplyData }; beforeSetup?: Omit<Answers, 'beforeSetup'> }

const FILES = import.meta.glob<{ default: Answers }>('../test/engine-answers/*/answers.json', { eager: true });
const answers = Object.fromEntries(Object.entries(FILES).map(([path, file]) => [path.split('/').slice(-2)[0], file.default]));
const ids = (answer: EndstateApplyData) => settingsOffered(answer).map(module => module.id);

const row = (moduleId: string, fields: Partial<ConfigResolution>) => ({ moduleId, resolution: 'direct', status: 'planned', reason: null, ...fields }) as ConfigResolution;

describe('the settings that a setup offers', () => {
  // What a real engine on Linux answered: before the settings are asked for, and after.
  it.each([
    ['windows-settings', ['apps.vscodium'], ['apps.vscodium']],
    ['windows-settings-by-version', [], []],
    ['windows-no-settings', [], []],
    ['linux-source-list', [], []],
    ['linux-settings', ['apps.vscodium', 'apps.conda', 'apps.aria2'], ['apps.vscodium', 'apps.conda', 'apps.aria2']],
    ['linux-settings-by-version', ['apps.ripgrep', 'apps.poetry'], ['apps.ripgrep']],
  ])('are those that the engine speaks of, for %s', (name, before, after) => {
    const { apply, restore } = answers[name];
    expect(apply.data.restoreModulesAvailable).toBeUndefined();
    expect(ids(apply.data)).toEqual(before);
    expect(ids(restore.data)).toEqual(after);
    expect(defaultModules(restore.data)).toEqual(after);
  });

  // Without nix the engine cannot look for an app of it. The run sets nix up, installs the app and then looks again.
  it.each([
    ['linux-settings', ['apps.vscodium', 'apps.conda', 'apps.aria2']],
    ['linux-settings-by-version', ['apps.ripgrep', 'apps.poetry']],
  ])('are the same while the apps wait for the one-time setup, for %s', (name, all) => {
    const { apply, restore } = answers[name].beforeSetup!;
    expect(ids(apply.data)).toEqual(all);
    expect(defaultModules(restore.data)).toEqual(all);
  });

  it('are not those that the engine could not look for although nothing waits', () => {
    const configResolutions = [row('apps.notes', { resolution: 'unknown', status: 'skipped', reason: 'target_detection_failed' })];
    expect(settingsOffered({ configResolutions, actions: [{ id: 'notes', status: 'present' }] })).toEqual([]);
  });

  it('has a name for each, and one entry however the engine writes its id', () => {
    expect(settingsOffered(answers['linux-settings'].restore.data).every(module => module.displayName)).toBe(true);
    expect(settingsOffered({ restoreModulesAvailable: [{ id: 'notes', displayName: 'Notes' }], configResolutions: [row('apps.notes', {})] })).toEqual([{ id: 'notes', displayName: 'Notes' }]);
  });

  it('selects the settings of apps by itself, also unverified ones, and none that change the computer or cannot come', () => {
    const answer = {
      restoreModulesAvailable: ['apps.notes', 'apps.paint', 'apps.chat', 'apps.player', 'desktop.clock'].map(id => ({ id, displayName: id })),
      configResolutions: [
        row('apps.notes', { resolution: 'legacy_unverified' }),
        row('apps.paint', { resolution: 'legacy_unverified', status: 'skipped', reason: 'target_not_detected' }),
        row('apps.chat', { status: 'skipped', reason: 'target_not_detected' }),
        row('desktop.clock', {}),
      ],
    };
    expect(defaultModules(answer)).toEqual(['apps.notes', 'apps.chat', 'apps.player']);
    expect(isUnverified(answer.configResolutions)).toBe(true);
    expect(isUnverified(answer.configResolutions.slice(2))).toBe(false);
  });
});
