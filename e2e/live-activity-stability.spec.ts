import { test, expect } from '@playwright/test';
import { installMockEngine, type MockEngineOptions } from './helpers/mock-engine';
import { installButton, openApp, openSetupOf, setupCounts, setupResult } from './helpers/ui-mode';

/**
 * E2E tests for live activity stability during setup flow.
 *
 * Selecting a profile auto-starts preview. Live activity events stream inline
 * within the SetupFlow component during both preview and apply phases.
 */

// Every engine command streams both apps, 10ms apart.
const STREAMING_ENGINE: MockEngineOptions = {
  streamOn: 'every-command',
  itemDelayMs: 10,
  apps: [
    { id: 'app-1', name: 'Test App 1', installs: true },
    { id: 'app-2', name: 'Test App 2', status: 'present', reason: 'already_installed' },
  ],
};

test.describe('Live Activity Stability', () => {
  test.beforeEach(async ({ page }) => {
    await installMockEngine(page, STREAMING_ENGINE);
    await openApp(page);
  });

  test('setup flow displays profile list on entry', async ({ page }) => {
    await page.locator('[data-testid="intent-setup"]').click();
    await expect(page.locator('[data-testid="setup-flow"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-testid="profile-card-test-profile"]')).toBeVisible({ timeout: 10000 });
  });

  test('preview completes and shows results inline', async ({ page }) => {
    await openSetupOf(page);
    await expect(setupCounts(page)).toContainText('1 ready');
    await expect(setupCounts(page)).toContainText('1 already here');
  });

  test('app names appear in preview results', async ({ page }) => {
    await openSetupOf(page);
    await expect(page.getByRole('button', { name: /^Test App 1, / })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Test App 2, / })).toHaveCount(1);
  });

  test('Apply changes button appears when apps need installing', async ({ page }) => {
    await openSetupOf(page);
    await expect(setupCounts(page)).toContainText('1 ready');
    await expect(installButton(page)).toBeVisible();
  });

});

test.describe('Double-Run Prevention', () => {
  test.beforeEach(async ({ page }) => {
    await installMockEngine(page, { ...STREAMING_ENGINE, applyCallCounter: '__test_runCount' });
    await openApp(page);
  });

  test('profile selection triggers exactly one preview run', async ({ page }) => {
    await openSetupOf(page);

    const runCount = await page.evaluate(() => (window as any).__test_runCount);
    expect(runCount).toBe(1);
  });

  test('apply completes after a single click', async ({ page }) => {
    await openSetupOf(page);

    await page.evaluate(() => { (window as any).__test_runCount = 0; });

    // Single click on Apply changes
    await installButton(page).click();
    await expect(setupResult(page)).toContainText('1 installed', { timeout: 10000 });

    // Verify exactly one apply run was executed
    const runCount = await page.evaluate(() => (window as any).__test_runCount);
    expect(runCount).toBe(1);
  });
});
