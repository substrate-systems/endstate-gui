import { test, expect } from '@playwright/test';
import { installMockEngine } from './helpers/mock-engine';
import { installButton, openApp, openSetupOf, setupResult } from './helpers/ui-mode';

/**
 * Preview to Apply Transition Tests
 * Verifies the core flow: open a save -> look -> install -> result
 */
test.describe('Preview to Apply Transition', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await installMockEngine(page, {
      applyCallCounter: '__APPLY_CALL_COUNT__',
      settleDelayMs: { apply: 50 },
      apps: [{ id: 'Notepad++.Notepad++', name: 'Notepad++', installs: true }],
    });
    await openApp(page, baseURL);
  });

  test('Selecting profile triggers exactly ONE preview call', async ({ page }) => {
    await openSetupOf(page);

    const previewCount = await page.evaluate(() => (window as any).__APPLY_CALL_COUNT__);
    expect(previewCount).toBe(1);
    await expect(installButton(page)).toBeVisible();
  });

  test('Preview then Apply executes two separate calls', async ({ page }) => {
    await openSetupOf(page);
    expect(await page.evaluate(() => (window as any).__APPLY_CALL_COUNT__)).toBe(1);

    await installButton(page).click();
    await expect(setupResult(page)).toContainText('1 installed', { timeout: 10000 });
    expect(await page.evaluate(() => (window as any).__APPLY_CALL_COUNT__)).toBe(2);
  });

  test('the look names the app', async ({ page }) => {
    await openSetupOf(page);
    await expect(page.getByRole('button', { name: /^Notepad\+\+, / })).toBeVisible();
  });
});
