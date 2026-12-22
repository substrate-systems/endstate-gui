import { expect, test, type Page } from '@playwright/test';
import { installRecordedEngine, type Recording } from './helpers/recorded-engine';
import { openApp } from './helpers/ui-mode';

/**
 * A saved setup with settings, from the file to the result, with the answers of a real engine on Linux. There the engine
 * speaks of settings in `configResolutions`, in `settings` and in warnings, and lists some that it does not carry.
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
  const filterOf = (call: string[]) => call[call.indexOf('--restore-filter') + 1];

  test('offers only the settings that come from Windows', async ({ page }) => {
    await open(page, 'windows-settings');
    await expect(page.getByText('This profile includes settings for 1 app')).toBeVisible();
    await expect(page.getByText('Local configuration and checks not carried to this system.')).toBeVisible();
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(1);
    await expect(settings(page)).toBeChecked();
    // One preference has no file version to compare, so there is nothing to warn of.
    await expect(page.getByText('Settings are backed up first.')).toBeVisible();
    expect(filterOf(await run(page))).toBe('apps.vscodium');
  });

  for (const name of ['windows-settings-by-version', 'windows-no-settings', 'linux-source-list'] as const) {
    test(`installs from ${name}, and offers no settings`, async ({ page }) => {
      await open(page, name);
      await expect(page.getByTestId('restore-intent-toggle')).toHaveCount(0);
      expect(await run(page)).not.toContain('--enable-restore');
    });
  }

  test('does not offer settings that the engine lists and does not carry', async ({ page }) => {
    await open(page, 'windows-settings-older');
    await expect(page.getByText('This profile includes settings for 2 apps')).toBeVisible();
    // The sentence is the engine's own, with the names of the apps, in quotation marks, in place of their IDs.
    await expect(page.getByText('Settings of “Notepad++”, “bat”, “Poetry” have no restore entries for linux and are not restored')).toBeVisible();
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(2);
    await expect(page.getByTestId('config-module-selector')).not.toContainText('Poetry');
    expect(filterOf(await run(page))).toBe('apps.vscodium,apps.aria2');
  });

  test('keeps a setting unchecked while its app is skipped and matched again', async ({ page }) => {
    await open(page, 'windows-settings-older');
    await chooseSettings(page);
    const vscodium = page.getByTestId('config-module-selector').getByRole('checkbox', { name: 'VSCodium' });
    const match = async (option: string) => {
      await page.getByRole('combobox', { name: 'Destination choice for VSCodium' }).click();
      await page.getByRole('option', { name: option }).click();
    };
    await vscodium.click();
    await match('Skip this app');
    await expect(settings(page)).toHaveCount(1);
    await match('Use default match');
    await expect(settings(page)).toHaveCount(2);
    await expect(vscodium).not.toBeChecked();
    expect(filterOf(await run(page))).toBe('apps.aria2');
  });

  test('goes back to the choice when the engine refuses the run', async ({ page }) => {
    await open(page, 'linux-source-list');
    await page.getByRole('checkbox', { name: 'Include Git' }).click();
    await page.getByTestId('setup-flow-apply').click();
    await expect(page.getByText('Something went wrong')).toBeVisible();
    await page.getByRole('button', { name: 'Back to your choices' }).click();
    await expect(page.getByText('Preview complete')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Include Git' })).not.toBeChecked();
    // With every app the engine takes the run.
    await page.getByRole('checkbox', { name: 'Include Git' }).click();
    expect(await run(page)).not.toContain('--only');
  });

  test('offers the settings of a Linux file, and brings back the chosen ones', async ({ page }) => {
    await open(page, 'linux-settings');
    await expect(page.getByText('This profile includes settings for 3 apps')).toBeVisible();
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(3);
    await expect(page.getByText('Endstate cannot check that these settings fit the app versions here. It keeps a copy of what it replaces, and Undo brings it back.')).toBeVisible();
    await page.getByTestId('config-module-selector').getByRole('checkbox', { name: 'conda (Miniconda)' }).click();
    // The engine names a Flatpak by its package. Its settings have the name of the app all the same.
    await expect(settings(page).and(page.getByRole('checkbox', { name: 'VSCodium' }))).toBeChecked();
    expect(filterOf(await run(page))).toBe('apps.vscodium,apps.aria2');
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
    expect(filterOf(call)).toBe('apps.ripgrep,apps.poetry');
    await expect(page.getByText('RESTORED').first()).toBeVisible();
  });

  test('does not offer settings that this computer cannot write', async ({ page }) => {
    await open(page, 'linux-settings-by-version');
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(1);
    await expect(page.getByTestId('config-module-selector').getByRole('checkbox', { name: 'ripgrep' })).toBeChecked();
  });
});
