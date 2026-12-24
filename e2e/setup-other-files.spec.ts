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
    const run = async (_settings: unknown, command: string, args: string[]) => {
      (window as any).__calls.push([command, ...args]);
      if (command === 'capabilities') {
        return kit.result({ commands: { apply: { flags: ['--restore-filter'] } }, features: { restoreFilter: { manifestEntries: '_manifest' } } });
      }
      const startup = kit.startup(command);
      if (startup) return startup;
      if (command !== 'apply') return kit.result({});
      const at = args.indexOf('--restore-filter');
      const filter = at >= 0 ? args[at + 1].split(',') : null;
      const rows = entries.map((row) => ({ ...row, selected: !filter || filter.includes(row.module ?? '_manifest') }));
      const dryRun = args.includes('--dry-run');
      const leftOut = filter && !filter.includes('_manifest');
      return kit.result({
        dryRun,
        outcome: dryRun ? 'preview' : 'complete',
        summary: { total: 1, success: dryRun ? 0 : 1, skipped: 0, failed: 0 },
        actions: [{ id: 'demo', ref: 'Vendor.Demo', driver: 'winget', name: 'Demo Editor', status: dryRun ? 'to_install' : 'installed', manual: null }],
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
