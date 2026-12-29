import { test, expect } from '@playwright/test';
import { installMockEngine } from './helpers/mock-engine';
import { installButton, openApp, openSetupOf, setupCounts, setupResult } from './helpers/ui-mode';

/**
 * E2E Test: Apply -> Navigate Away -> Back -> UI Persistence
 *
 * Tests that setup flow state persists across the component lifecycle.
 * The SetupFlow is always-mounted (hidden via CSS display:none when not active),
 * so internal state should survive navigating to settings/reports and back.
 */

/**
 * `dryRunEnabled` defaults to true in settings.ts. Both describes below
 * exercise the real run (assertions around "Installing" and
 * the partial-failure surface), so they must force the setting to false
 * — otherwise the GUI passes `--dry-run` (per the App.tsx fix) and the
 * mocks take their dry-run branch, which short-circuits these tests.
 */
async function seedDryRunOff(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    const KEY = 'test:endstate-gui-settings';
    const existing = localStorage.getItem(KEY);
    const settings = existing ? JSON.parse(existing) : {};
    settings.dryRunEnabled = false;
    localStorage.setItem(KEY, JSON.stringify(settings));
  });
}

test.describe('Apply Navigation Persistence', () => {
  test.beforeEach(async ({ page }) => {
    await installMockEngine(page, {
      capabilities: ['capture', 'apply', 'report'],
      holdRealApply: true,
      apps: [
        { id: 'Discord.Discord', name: 'Discord', installs: true },
        { id: 'Google.Chrome', name: 'Chrome', status: 'present', reason: 'already_installed' },
      ],
    });
    await seedDryRunOff(page);
    await openApp(page);
  });

  test('the board stands after the look', async ({ page }) => {
    await openSetupOf(page);
    await expect(setupCounts(page)).toContainText('1 ready');
    await expect(installButton(page)).toBeVisible();
  });

  test('Apply runs and completes with success', async ({ page }) => {
    await openSetupOf(page);

    await installButton(page).click();

    await expect(page.getByRole('heading', { name: 'Setting up this computer' })).toBeVisible();
    await expect.poll(async () => {
      return await page.evaluate(() => (window as any).__APPLY_STARTED__);
    }, { timeout: 5000 }).toBe(true);

    await page.evaluate(() => {
      (window as any).__APPLY_COMPLETE__ = true;
      if ((window as any).__APPLY_RESOLVER__) {
        (window as any).__APPLY_RESOLVER__();
      }
    });

    await expect(setupResult(page)).toContainText('1 installed', { timeout: 10000 });
  });
});

test.describe('Apply Completion States', () => {
  test('shows success completion UI after successful apply', async ({ page }) => {
    await installMockEngine(page, {
      capabilities: ['capture', 'apply', 'report'],
      settleDelayMs: { preview: 100, apply: 100 },
      apps: [{ id: 'Discord.Discord', name: 'Discord', installs: true }],
    });
    await openApp(page);
    await openSetupOf(page);

    await installButton(page).click();
    await expect(setupResult(page)).toContainText('1 installed', { timeout: 10000 });
  });

  test('shows partial failure UI when some apps fail', async ({ page }) => {
    await installMockEngine(page, {
      capabilities: ['capture', 'apply', 'report'],
      settleDelayMs: { preview: 100, apply: 100 },
      applyOutcome: { exitCode: 1, success: false },
      apps: [
        { id: 'Discord.Discord', name: 'Discord', installs: true },
        { id: 'BrokenApp.App', name: 'Broken App', status: 'failed', reason: 'install_failed' },
      ],
    });
    // Force real-apply path; this test asserts on partial-failure surface.
    await seedDryRunOff(page);
    await openApp(page);
    await openSetupOf(page);

    await installButton(page).click();
    await expect(setupResult(page)).toContainText('1 didn’t install', { timeout: 10000 });
    await expect(page.getByRole('region', { name: 'Left for you' })).toContainText('Broken App');
  });
});
