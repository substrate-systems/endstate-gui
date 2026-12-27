/** Every status that the engine can send for the Home Manager configuration, and one that it may send later. */
import { describe, expect, it } from 'vitest';
import type { AppEvent } from './apply-utils';
import { deriveCountersFromEvents, getActivityRowLabel, itemEventToAppEvent } from './apply-utils';
import { homeManagerCheckText, settleHomeManager } from './home-manager-item';
import type { EnginePhase, ItemEvent } from './streaming-events';
import type { EndstateApplyData } from '../types';

const FLAKE = '/home/example/dotfiles#example';

const item = (status: unknown, reason = '', message = '', phase: EnginePhase = 'config', name = 'home-manager') => itemEventToAppEvent({
  version: 1, runId: 'run-1', timestamp: '2026-12-20T00:00:00Z', event: 'item', id: FLAKE, driver: 'nix', name, status, reason, message,
} as unknown as ItemEvent, phase);

const shown = (row: AppEvent) => {
  const { shortLabel, color, needsAction } = getActivityRowLabel(row, 'apply');
  return [`${shortLabel} ${row.name} · ${row.secondary}`, color, needsAction ?? false];
};

describe('the Home Manager configuration in a run', () => {
  it.each([
    ['would_configure', 'dry_run', 'TO ACTIVATE Home Manager configuration · The setup will activate it', 'action', false],
    ['configuring', '', 'ACTIVATING Home Manager configuration · Endstate is activating it', 'info', false],
    ['configured', '', 'ACTIVATED Home Manager configuration · It is active now', 'success', false],
    ['action_required', 'external_home_manager', 'MANUAL Home Manager configuration · Not activated, because you have one of your own. Import the module that Endstate made into it.', 'warn', true],
    ['present', '', 'CONFIRMED Home Manager configuration · It is active', 'success', false],
    ['skipped', 'restore_not_enabled', 'SKIPPED Home Manager configuration · The setup ran without its settings', 'muted', false],
    ['skipped', 'file_expectations_unavailable', 'SKIPPED Home Manager configuration · Endstate has no record of its files', 'muted', false],
    ['skipped', 'a_new_reason', 'SKIPPED Home Manager configuration · Endstate left it out', 'muted', false],
  ])('says in plain words what %s (%s) means', (status, reason, line, color, needsAction) => {
    expect(shown(item(status, reason))).toEqual([line, color, needsAction]);
  });

  it.each([
    ['install_failed', 'Couldn\'t activate this configuration'],
    ['target_collision', 'Another part of this setup writes the same files'],
    ['target_detection_failed', 'Endstate could not check which files it writes'],
    ['home_files_would_be_removed', 'It would remove files of your current Home Manager configuration'],
    ['recovery_required', 'An interrupted restore has to be finished first'],
    ['setting_conflict', 'It would write a setting that changed after an earlier restore'],
    ['unreadable', 'Endstate could not read its state'],
    ['missing', 'It is not active, or one of its files is missing'],
    ['config_drift', 'It is not as the setup should have left it'],
    ['a_new_reason', 'Couldn\'t activate this configuration'],
    ['toString', 'Couldn\'t activate this configuration'],
  ])('says that the configuration failed, never an app (%s)', (reason, text) => {
    expect(shown(item('failed', reason))).toEqual([`FAILED Home Manager configuration · ${text}`, 'error', false]);
  });

  it.each(['postponed', '', 'toString', undefined, null, 7])('says that the outcome is not known for a status that it does not know (%s)', (status) => {
    expect(shown(item(status))).toEqual(['UNKNOWN Home Manager configuration · What happened to it is not known', 'warn', false]);
  });

  it('keeps the words of the engine for the hover title, and shows neither them nor the place in the row', () => {
    const row = item('failed', 'target_collision', 'Home-manager targets overlap another selected settings writer');
    expect(row.title).toBe('Home Manager configuration · Another part of this setup writes the same files\nHome-manager targets overlap another selected settings writer');
    expect(JSON.stringify([row.name, row.secondary])).not.toMatch(/overlap|dotfiles/);
    expect(item('postponed', '', 'Waits for a login').title).toContain('postponed');
  });

  it('is no app: it counts nowhere as one, and an app of that name stays an app', () => {
    expect(deriveCountersFromEvents([item('configured'), item('failed', 'install_failed'), item('present')])).toMatchObject({ installed: 0, alreadyPresent: 0, failed: 0 });
    expect(item('installed', '', '', 'apply')).toMatchObject({ app: FLAKE, statusKey: 'installed' });
    expect(item('installed', '', '', 'apply').kind).toBeUndefined();
    expect(item('failed', 'install_failed', '', 'config', 'Editor').secondary).toBe('Couldn\'t install this app');
  });

  it('is told by its name and its status when the phase is not known', () => {
    expect(shown(item('configured', '', '', 'apply'))[0]).toBe('ACTIVATED Home Manager configuration · It is active now');
  });
});

describe('the Home Manager configuration when the run is over', () => {
  const EDITOR: AppEvent = { app: 'editor', action: 'Installed', statusKey: 'installed' };
  const settled = (rows: AppEvent[], stage?: EndstateApplyData['homeManager']) => settleHomeManager(rows, stage).map((row) => (row.kind ? shown(row)[0] : row.app));

  it('leaves a run without it alone, and keeps what the events said', () => {
    expect(settled([EDITOR])).toEqual(['editor']);
    expect(settled([item('failed', 'target_collision'), EDITOR], { flake: FLAKE, activated: false }))
      .toEqual(['FAILED Home Manager configuration · Another part of this setup writes the same files', 'editor']);
    expect(settled([item('would_configure', 'dry_run')], { flake: FLAKE, activated: false })).toEqual(['TO ACTIVATE Home Manager configuration · The setup will activate it']);
  });

  it('takes from the result what an event did not say', () => {
    const active = 'ACTIVATED Home Manager configuration · It is active now';
    expect(settled([item('configuring'), EDITOR], { activated: true })).toEqual([active, 'editor']);
    expect(settled([EDITOR], { activated: true })).toEqual(['editor', active]);
    expect(settled([item('postponed')], { activated: true })).toEqual([active]);
  });

  it('never leaves it at work, and never calls it done without proof', () => {
    const unknown = 'UNKNOWN Home Manager configuration · What happened to it is not known';
    expect(settled([item('configuring')])).toEqual([unknown]);
    expect(settled([item('configuring')], { activated: false })).toEqual([unknown]);
    expect(settled([EDITOR], { activated: false })).toEqual(['editor', unknown]);
  });

  it('names the place of the module to import in the hover title', () => {
    const modulePath = '/home/example/.local/state/endstate/home/module.nix';
    const stage = { activated: false, ownershipAction: { modulePath, message: 'Import the generated module.' } };
    for (const rows of [[item('action_required', 'external_home_manager', 'Import the generated module.')], []]) {
      const [row] = settleHomeManager(rows, stage);
      expect(shown(row)[1]).toBe('warn');
      expect(row.title!.split('\n').slice(1)).toEqual(['Import the generated module.', modulePath]);
      expect(row.secondary).not.toContain(modulePath);
    }
  });
});

describe('the Home Manager configuration in the check after a setup', () => {
  it.each([
    ['fail', 'config_drift', 'It is not as the setup should have left it'],
    ['fail', 'missing', 'It is not active, or one of its files is missing'],
    ['fail', 'unreadable', 'Endstate could not read its state'],
    ['fail', 'a_new_reason', 'Check failed'],
    ['skipped', 'restore_not_enabled', 'Not checked · The setup ran without its settings'],
    ['skip', 'file_expectations_unavailable', 'Not checked · Endstate has no record of its files'],
    ['skip', undefined, 'Not checked'],
    ['postponed', undefined, 'The result of its check is not known'],
  ])('says what %s (%s) means', (status, reason, text) => {
    expect(homeManagerCheckText({ status, reason })).toBe(text);
  });
});
