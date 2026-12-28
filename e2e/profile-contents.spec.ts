import { test, expect } from './fixtures/tauri';
import { goToApplyPage } from './helpers/ui-mode';

const PROFILE_PATH = 'C:\\test\\profiles\\example-desktop.jsonc';

test.describe('what a save holds', () => {
  test.use({
    tauriMockOptions: {
      initialProfileFiles: [PROFILE_PATH],
    },
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      // Let the app install its committed scenario-driven mock instead of the
      // fixture's generic boot mock, then select the inspection scenario.
      (window as any).__ENDSTATE_MOCK_ENGINE__ = undefined;
      (window as any).__ENDSTATE_E2E_SCENARIO__ = 'profile_inspect_ok';
      (window as any).__ENDSTATE_E2E_COMMANDS__ = [];
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await goToApplyPage(page);
  });

  const commands = (page: import('@playwright/test').Page): Promise<Array<{ command: string; args: string[] }>> =>
    page.evaluate(() => (window as any).__ENDSTATE_E2E_COMMANDS__);

  test('shows in the list without a look at this computer', async ({ page }) => {
    await expect(page.getByTestId('profile-card-example-desktop')).toContainText('72 apps');
    const ran = await commands(page);
    expect(ran).toContainEqual({ command: 'profile', args: ['inspect', PROFILE_PATH] });
    expect(ran.some(({ command }) => ['apply', 'preview', 'detect'].includes(command))).toBe(false);
  });

  test('is behind "About this save" on its board', async ({ page }) => {
    await page.getByTestId('profile-card-example-desktop').getByRole('button').first().click();
    await page.getByRole('button', { name: 'About this save' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('72 apps, the settings of 8 apps');
    await expect(dialog).toContainText(PROFILE_PATH);
    await expect(dialog.getByText('Endstate could not read everything in this file, so something can be missing here')).toBeVisible();
    await dialog.getByText('Settings of apps, 8').click();
    await expect(dialog.getByRole('listitem')).toHaveCount(8);
    await expect(dialog.getByRole('listitem').filter({ hasText: 'Absent settings' })).toContainText('Its app is not in this save');

    // Ids and counts of entries are for a person who looks into a problem.
    await expect(dialog.getByText('1 captured entry', { exact: true })).toHaveCount(0);
    await expect(dialog.getByText('apps.hidden-module-id')).toHaveCount(0);
  });
});
