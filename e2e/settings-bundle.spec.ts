import { expect, test, type Page } from '@playwright/test';
import { installRecordedEngine, type Recording } from './helpers/recorded-engine';
import { appTick, bringSettings, installButton, openApp, openSetupOf, openSetupPart, runSetup, setupIsReady, showAppList } from './helpers/ui-mode';

/**
 * A saved setup with settings, from the file to the result, with the answers of a real engine on Linux. There the engine
 * speaks of settings in `configResolutions`, in `settings` and in warnings, and lists some that it does not carry.
 */
test.describe('Set up from a file with settings, on Linux', () => {
  async function open(page: Page, name: Recording, computer?: { beforeSetup: boolean }) {
    await installRecordedEngine(page, name, computer);
    await openApp(page);
    await openSetupOf(page);
  }
  /** Turns the settings on, and opens the list with a tick for each app that has some. */
  const chooseSettings = async (page: Page) => {
    await bringSettings(page);
    await openSettings(page);
  };
  const openSettings = async (page: Page) => {
    await openSetupPart(page, /ettings of /);
    await expect(page.getByTestId('config-module-selector')).toBeVisible();
  };
  const close = (page: Page) => page.keyboard.press('Escape');
  const settings = (page: Page) => page.getByTestId('config-module-selector').getByRole('checkbox');
  /** Starts the setup and returns its call. */
  async function run(page: Page) {
    if (await page.getByRole('dialog').isVisible()) await close(page);
    await runSetup(page);
    return page.evaluate(() => ((window as any).__setupCalls as string[][]).filter(call => call[0] === 'apply' && !call.includes('--dry-run')).at(-1)!);
  }
  const filterOf = (call: string[]) => call[call.indexOf('--restore-filter') + 1];

  test('offers only the settings that come from Windows', async ({ page }) => {
    await open(page, 'windows-settings');
    await expect(page.getByText('The settings of 2 apps can come along')).toBeVisible();
    await expect(page.getByText('Endstate cannot bring the settings files of aria2, Notepad++ to Linux, so they stay in the save')).toBeVisible();
    await chooseSettings(page);
    await expect(settings(page).and(page.getByRole('checkbox', { checked: true }))).toHaveCount(2);
    // Those that stay are in the list with their reason, and without a box.
    await expect(settings(page)).toHaveCount(2);
    for (const app of ['aria2', 'Notepad++']) await expect(page.getByTestId('config-module-selector').getByText(`Endstate knows no place on Linux for this setting of ${app}`)).toBeVisible();
    expect(filterOf(await run(page)).split(',').sort()).toEqual(['apps.bat', 'apps.vscodium']);
  });

  for (const name of ['windows-settings-by-version', 'windows-no-settings', 'linux-source-list'] as const) {
    test(`installs from ${name}, and offers no settings`, async ({ page }) => {
      await open(page, name);
      await expect(page.getByRole('switch')).toHaveCount(0);
      expect(await run(page)).not.toContain('--enable-restore');
    });
  }

  test('does not offer settings that the engine lists and does not carry', async ({ page }) => {
    await open(page, 'windows-settings-older');
    await expect(page.getByText('The settings of 3 apps can come along')).toBeVisible();
    await expect(page.getByText('Endstate cannot bring the settings files of Notepad++, Poetry to Linux, so they stay in the save')).toBeVisible();
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(3);
    for (const app of ['Poetry', 'Notepad++']) await expect(page.getByTestId('config-module-selector').getByText(`Endstate knows no place on Linux for this setting of ${app}`)).toBeVisible();
    expect(filterOf(await run(page)).split(',').sort()).toEqual(['apps.aria2', 'apps.bat', 'apps.vscodium']);
  });

  test('keeps a setting unchecked while its app is left out and taken again', async ({ page }) => {
    await open(page, 'windows-settings-older');
    await chooseSettings(page);
    const vscodium = page.getByTestId('config-module-selector').getByRole('checkbox', { name: 'VSCodium' });
    await vscodium.click();
    await close(page);
    await showAppList(page);
    await appTick(page, 'VSCodium').click();
    await openSettings(page);
    await expect(settings(page)).toHaveCount(2);
    await close(page);
    await appTick(page, 'VSCodium').click();
    await openSettings(page);
    await expect(settings(page)).toHaveCount(3);
    await expect(vscodium).not.toBeChecked();
    expect(filterOf(await run(page)).split(',').sort()).toEqual(['apps.aria2', 'apps.bat']);
  });

  test('goes back to the choice when the engine refuses the run', async ({ page }) => {
    await open(page, 'linux-source-list');
    await showAppList(page);
    await appTick(page, 'Git').click();
    await page.evaluate(() => { (window as any).__refusesRuns = true; });
    await installButton(page).click();
    await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to your choices' }).click();
    await setupIsReady(page);
    await showAppList(page);
    await expect(appTick(page, 'Git')).not.toBeChecked();
    await page.evaluate(() => { (window as any).__refusesRuns = false; });
    const call = await run(page);
    expect(call[call.indexOf('--only') + 1].split(',')).not.toContain('git');
  });

  test('offers the settings of a Linux file, and brings back the chosen ones', async ({ page }) => {
    await open(page, 'linux-settings');
    await expect(page.getByText('The settings of 3 apps can come along')).toBeVisible();
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(3);
    await expect(page.getByText('Endstate cannot check that these settings fit the app versions here. It keeps a copy of what it replaces, and Undo brings it back.')).toBeVisible();
    await page.getByTestId('config-module-selector').getByRole('checkbox', { name: 'conda (Miniconda)' }).click();
    // The engine names a Flatpak by its package. Its settings have the name of the app all the same.
    await expect(settings(page).and(page.getByRole('checkbox', { name: 'VSCodium' }))).toBeChecked();
    expect(filterOf(await run(page))).toBe('apps.vscodium,apps.aria2');
    // The engine does not say on Linux which app a file belongs to, so no app counts as one without settings.
    await expect(page.getByText('without settings')).toHaveCount(0);
  });

  test('brings settings back in the run that sets the package manager up', async ({ page }) => {
    await open(page, 'linux-settings-by-version', { beforeSetup: true });
    await chooseSettings(page);
    await expect(settings(page).and(page.getByRole('checkbox', { checked: true }))).toHaveCount(2);
    const call = await run(page);
    expect(call).toContain('--bootstrap-backends');
    expect(filterOf(call)).toBe('apps.ripgrep,apps.poetry');
    // The recorded computer has no way to write the settings of one of the two. The line says so in plain words.
    await expect(page.getByText('Settings of Poetry did not come back. This version of Endstate cannot put these settings back here.')).toBeVisible();
    await expect((await openSetupPart(page, /the other settings/)).getByRole('listitem')).toHaveText(/^ripgrep.* came back$/);
  });

  test('does not offer settings that this computer cannot write', async ({ page }) => {
    await open(page, 'linux-settings-by-version');
    await chooseSettings(page);
    await expect(settings(page)).toHaveCount(1);
    await expect(page.getByTestId('config-module-selector').getByRole('checkbox', { name: 'ripgrep' })).toBeChecked();
  });
});
