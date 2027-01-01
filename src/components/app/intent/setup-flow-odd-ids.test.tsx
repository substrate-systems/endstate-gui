/** An ID can be the name of something that every object has, for example "constructor". It is an ID like any other. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent } from '@/test/test-utils';
import { bringSettings, install, openSetup, openSettings, showList } from '@/test/setup-flow';
import { looks } from '@/test/fake-look';
import { moduleName } from '@/lib/module-names';
import type { ApplyAction, ConfigResolution, RestoreEntryRow } from '@/types';
import { SetupFlow } from './setup-flow';

const IDS = ['constructor', 'toString', 'valueOf', 'hasOwnProperty'];
const profile = { name: 'example', path: '/profiles/example.zip', displayName: 'example', extension: '.zip' as const, isBundle: true };

const actions = IDS.map((id): ApplyAction => (
  { id, ref: id, name: `App ${id}`, driver: id, status: 'to_install', reason: 'missing', mapping: { sourceId: id, class: 'exact' } }) as unknown as ApplyAction);
const restoreEntries = IDS.map((id): RestoreEntryRow => (
  { type: 'config-set', module: `apps.${id}`, source: `./configs/${id}`, captureId: id, configSetId: 'default' }) as RestoreEntryRow);
const resolutions = (status: string, reason: string | null) => IDS.map((id): ConfigResolution => (
  { captureId: id, moduleId: `apps.${id}`, configSetId: 'default', targetCandidates: [], resolution: 'direct', reason, migrationPath: [], resolvedTargets: [], status, label: '', message: '', remediation: null }) as ConfigResolution);
/** The engine gives these lists as JSON, so an ID can be any key of them. */
const lists = {
  configModuleMap: JSON.parse('{"notes":"apps.notes"}') as Record<string, string>,
  packageModuleMap: JSON.parse('{"winget:notes":["apps.notes"]}') as Record<string, string[]>,
  destinationChoices: {},
};

describe('an ID that is also the name of something else', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); });

  it.each(['restored', 'skipped', 'rolled_back', 'constructor'])('has its own name on every screen of a setup, also when its settings end as %s', async (status) => {
    const onApply = vi.fn(async () => ({
      success: true, installed: IDS.length, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [], stateRunId: 'run-1',
      actions: actions.map((row) => ({ ...row, status: 'installed' })), restoreEntries, configResolutions: resolutions(status, status === 'restored' ? null : 'constructor'), ...lists,
      warnings: IDS.map((id) => ({ code: id, message: `A note of ${id}`, moduleId: `apps.${id}` })),
    }));
    renderWithProviders(
      <SetupFlow
        profiles={[profile]} onBack={vi.fn()} onOpenProfilesFolder={vi.fn()} onRefreshProfiles={vi.fn(async () => undefined)} onFileDrop={vi.fn()} onUnsupportedFiles={vi.fn()}
        onDeleteProfile={vi.fn()} isRunning={false} setupProgress={null} liveAppEvents={[]} liveConfigEvents={[]} onApply={onApply as never}
        onPreview={looks(async () => ({ success: true, installed: 0, alreadyPresent: 0, appEvents: [], actions, restoreEntries, configResolutions: resolutions('planned', null), ...lists }))}
      />,
    );
    await openSetup('example');
    await showList();
    for (const id of IDS) expect(screen.getAllByText(`App ${id}`).length).toBeGreaterThan(0);
    await bringSettings();
    await openSettings();
    for (const id of IDS) expect(screen.getByRole('checkbox', { name: moduleName(`apps.${id}`) })).toBeChecked();
    expect(document.body.textContent).not.toMatch(/native code|\[object|function /);
    await userEvent.keyboard('{Escape}');

    await install();
    expect(await screen.findByRole('group', { name: 'The result' })).toBeInTheDocument();
    // Settings that came need no sentence of their own. All others are named.
    if (status !== 'restored') {
      const more = screen.queryByRole('button', { name: /more for you$/ });
      if (more) await userEvent.click(more);
      expect(document.body.textContent).toMatch(/App constructor|Constructor/);
      if (more) await userEvent.keyboard('{Escape}');
    }
    for (const part of screen.getAllByRole('button', { name: /^See (?:them|the settings|the files|the places): / }).map((button) => button.getAttribute('aria-label')!)) {
      await userEvent.click(screen.getByRole('button', { name: part }));
      expect(screen.getByRole('dialog').textContent).not.toMatch(/native code|\[object|function /);
      await userEvent.keyboard('{Escape}');
    }
    expect(document.body.textContent).not.toMatch(/native code|\[object|function /);
  });
});
