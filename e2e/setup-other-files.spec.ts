import { test, expect, type Page } from '@playwright/test';
import { installEngineMocks } from './helpers/mock-engine';
import { openApp } from './helpers/ui-mode';

/**
 * A setup of an older version can hold files that are no longer part of an
 * app's settings. Engine 2.38 leaves them out of a filtered restore unless the
 * filter has the word of `features.restoreFilter`. The mock answers as the
 * engine does: a row without `module` is selected only by that word.
 */
async function openOlderSetup(page: Page) {
  await installEngineMocks(page, { settings: { dryRunEnabled: false, dryRunDefaultCorrected: true } });
  await page.addInitScript(() => {
    const kit = (window as any).__E2E_MOCK_KIT__;
    const entries = [
      { type: 'copy', target: 'C:\\Users\\user\\AppData\\Roaming\\Demo\\layout.xml', source: './configs/demo/layout.xml', module: 'apps.demo' },
      { type: 'copy', target: 'C:\\Users\\user\\AppData\\Roaming\\Demo\\sites.xml', source: './configs/demo/sites.xml', claimedModule: 'apps.demo' },
    ];
    (window as any).__calls = [];
    const run = async (_settings: unknown, command: string, args: string[], _onEvent?: unknown, options?: { onNdjsonEvent?: (event: unknown) => void }) => {
      (window as any).__calls.push([command, ...args]);
      if (command === 'capabilities') {
        return kit.result({ commands: { apply: { flags: ['--restore-filter', '--only'] }, verify: { flags: ['--restore-filter', '--only', '--no-restore'] } }, features: { restoreFilter: { manifestEntries: '_manifest' } } });
      }
      const startup = kit.startup(command);
      if (startup) return startup;
      if (command === 'verify') return kit.result({ summary: { total: 0, pass: 0, fail: 0 }, results: [] });
      if (command !== 'apply') return kit.result({});
      const listOf = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1].split(',') : null);
      const filter = listOf('--restore-filter');
      const withDemo = listOf('--only')?.includes('demo') ?? true;
      const rows = entries.map((row) => ({ ...row, selected: withDemo && (!filter || filter.includes(row.module ?? '_manifest')) }));
      const dryRun = args.includes('--dry-run');
      const status = dryRun ? 'to_install' : 'installed';
      const apps = [{ id: 'demo', ref: 'Vendor.Demo', name: 'Demo Editor' }, { id: 'notes', ref: 'Vendor.Notes', name: 'Notes' }]
        .filter(({ id }) => listOf('--only')?.includes(id) ?? true);
      for (const { ref, name } of apps) {
        options?.onNdjsonEvent?.({ version: 1, runId: 'run-1', timestamp: '2026-01-01T12:00:00Z', event: 'item', id: ref, driver: 'winget', status, reason: null, name });
      }
      const leftOut = filter && !filter.includes('_manifest');
      return kit.result({
        dryRun,
        outcome: dryRun ? 'preview' : 'complete',
        summary: { total: apps.length, success: dryRun ? 0 : apps.length, skipped: 0, failed: 0 },
        actions: apps.map((app) => ({ ...app, driver: 'winget', status, manual: null })),
        ...(dryRun ? {} : { stateRunId: 'run-1' }),
        configModuleMap: { 'Vendor.Demo': 'apps.demo' },
        restoreModulesAvailable: [{ id: 'apps.demo', displayName: 'Demo Editor', entryCount: 2 }],
        restoreEntries: rows,
        ...(leftOut ? { warnings: [{ code: 'restore_entries_not_selected', message: '--restore-filter leaves out restore entries that belong to no module of the catalogue: 1. They name apps.demo. Add _manifest to the filter to restore them as well.' }] } : {}),
      });
    };
    (window as any).__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateStreaming: run,
      runEndstateOnce: async (settings: unknown, command: string, args: string[]) => ({ success: true, ...(await run(settings, command, args)) }),
    };
  });
  await openApp(page);
  await page.getByTestId('intent-setup').click();
  await page.getByTestId('profile-card-test-profile').click();
  await page.getByRole('radio', { name: 'Install apps and restore settings' }).click();
  await page.getByRole('checkbox', { name: /Demo Editor/ }).last().click();
}

const liveFilters = (page: Page) => page.evaluate(() => (window as any).__calls
  .filter((call: string[]) => call[0] === 'apply' && !call.includes('--dry-run'))
  .map((call: string[]) => call[call.indexOf('--restore-filter') + 1]));

test('files outside app settings stay out without a tick, and the screen says so', async ({ page }) => {
  await openOlderSetup(page);
  const group = page.getByRole('group', { name: 'Other files in this setup' });
  await expect(group.getByText('sites.xml')).toBeVisible();
  await expect(group.getByText('layout.xml')).toHaveCount(0);
  await expect(group.getByText('Without this tick, files that this setup lists under Demo Editor stay out.')).toBeVisible();
  await expect(group.getByRole('checkbox')).not.toBeChecked();

  await page.getByTestId('setup-flow-apply').click();
  await expect(page.getByText(/Some files of this setup were not restored \(Demo Editor\)/)).toBeVisible();
  await expect(page.getByText(/_manifest/)).toHaveCount(0);
  expect(await liveFilters(page)).toEqual(['apps.demo']);
});

test('a tick restores them with the word of the engine', async ({ page }) => {
  await openOlderSetup(page);
  await page.getByRole('checkbox', { name: 'Restore these too' }).click();
  await page.getByTestId('setup-flow-apply').click();
  await expect(page.getByText('Setup complete')).toBeVisible();
  await expect(page.getByText(/were not restored/)).toHaveCount(0);
  expect(await liveFilters(page)).toEqual(['apps.demo,_manifest']);
});

test('ticked settings of an app that is left out are named before and after the run', async ({ page }) => {
  await openOlderSetup(page);
  await page.getByRole('checkbox', { name: 'Include Demo Editor' }).click();
  await expect(page.getByText('You leave out Demo Editor. Its ticked settings can stay out. If they do, the result names them.')).toBeVisible();
  await page.getByTestId('setup-flow-apply').click();
  await expect(page.getByText('Settings of Demo Editor were not restored, because you left that app out. To restore them, set up again with it.')).toBeVisible();
});

test('the check after the run does not open the other files', async ({ page }) => {
  await openOlderSetup(page);
  await page.getByRole('checkbox', { name: /Demo Editor/ }).last().click();
  await page.getByRole('checkbox', { name: 'Restore these too' }).click();
  await page.getByTestId('setup-flow-apply').click();
  await page.getByRole('button', { name: /^Verify/ }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__calls.find((call: string[]) => call[0] === 'verify')))
    .toEqual(['verify', '--profile', expect.any(String), '--no-restore']);
  expect(await liveFilters(page)).toEqual(['_manifest']);
});
