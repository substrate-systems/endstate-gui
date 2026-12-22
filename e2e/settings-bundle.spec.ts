import { expect, test, type Page } from '@playwright/test';
import { installRecordedEngine, type Recording } from './helpers/recorded-engine';
import { openApp } from './helpers/ui-mode';

/**
 * A saved setup with settings, from the file to the result, with the answers of a real engine on Linux. There the engine
 * sends no `restoreModulesAvailable`. It speaks of settings in `configResolutions` and `settings`, or not at all.
 */
test.describe('Set up from a file with settings, on Linux', () => {
  async function open(page: Page, name: Recording, computer?: { beforeSetup: boolean }) {
    await installRecordedEngine(page, name, computer);
    await openApp(page);
    await page.getByTestId('intent-setup').click();
    await page.getByTestId('profile-card-test-profile').click();
    await expect(page.getByText('Preview complete')).toBeVisible();
  }
  const chooseSettings = async (page: Page) => {
    await page.getByRole('radio', { name: 'Install apps and restore settings' }).click();
    await expect(page.getByTestId('config-module-selector')).toBeVisible();
  };
  const settings = (page: Page) => page.getByTestId('config-module-selector').getByRole('checkbox');
  /** Starts the setup and returns its call. */
  async function run(page: Page) {
    await page.getByTestId('setup-flow-apply').click();
    await expect(page.getByText('Setup complete')).toBeVisible();
    return page.evaluate(() => ((window as any).__setupCalls as string[][]).filter(call => call[0] === 'apply' && !call.includes('--dry-run')).at(-1)!);
  }

  test('offers only the settings that come from Windows', async ({ page }) => {
    await open(page, 'windows-settings');
    await expect(page.getByText('This profile includes settings for 1 app')).toBeVisible();
    await expect(page.getByText('Local configuration and checks not carried to this system.')).toBeVisible();
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(1);
    await expect(settings(page)).toBeChecked();
    // One preference has no file version to compare, so there is nothing to warn of.
    await expect(page.getByText('Settings are backed up first.')).toBeVisible();
    const call = await run(page);
    expect(call.slice(call.indexOf('--restore-filter'), call.indexOf('--restore-filter') + 2)).toEqual(['--restore-filter', 'apps.vscodium']);
  });

  for (const name of ['windows-settings-by-version', 'windows-no-settings', 'linux-source-list'] as const) {
    test(`installs from ${name}, and offers no settings`, async ({ page }) => {
      await open(page, name);
      await expect(page.getByTestId('restore-intent-toggle')).toHaveCount(0);
      expect(await run(page)).not.toContain('--enable-restore');
    });
  }

  test('offers the settings of a Linux file, and brings back the chosen ones', async ({ page }) => {
    await open(page, 'linux-settings');
    await expect(page.getByText('This profile includes settings for 3 apps')).toBeVisible();
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(3);
    await expect(page.getByText('Endstate cannot check that these settings fit the app versions here. It keeps a copy of what it replaces, and Undo brings it back.')).toBeVisible();
    await page.getByTestId('config-module-selector').getByRole('checkbox', { name: 'conda' }).click();
    const call = await run(page);
    expect(call.slice(call.indexOf('--restore-filter'), call.indexOf('--restore-filter') + 2)).toEqual(['--restore-filter', 'apps.vscodium,apps.aria2']);
    // The engine does not say on Linux which app a file belongs to, so no app counts as one without settings.
    await expect(page.getByRole('button', { name: /settings$/ }).first()).toBeVisible();
    await expect(page.getByText('without settings')).toHaveCount(0);
  });

  test('brings settings back in the run that sets the package manager up', async ({ page }) => {
    await open(page, 'linux-settings-by-version', { beforeSetup: true });
    await chooseSettings(page);
    await expect(settings(page).and(page.getByRole('checkbox', { checked: true }))).toHaveCount(2);
    const call = await run(page);
    expect(call).toContain('--bootstrap-backends');
    expect(call.slice(call.indexOf('--restore-filter'), call.indexOf('--restore-filter') + 2)).toEqual(['--restore-filter', 'apps.ripgrep,apps.poetry']);
    await expect(page.getByText('RESTORED').first()).toBeVisible();
  });

  test('does not offer settings that this computer cannot write', async ({ page }) => {
    await open(page, 'linux-settings-by-version');
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(1);
    await expect(page.getByTestId('config-module-selector').getByRole('checkbox', { name: 'ripgrep' })).toBeChecked();
  });
});
