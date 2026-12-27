import { test, expect } from '@playwright/test';
import { installMockEngine } from './helpers/mock-engine';
import { installButton, openApp, openSetupOf, setupCounts } from './helpers/ui-mode';

/**
 * Setup Flow Tests -- verifies the intent-based setup flow:
 * Landing -> "Set up this computer" -> a save -> the look at this computer -> the board
 *
 * Key mock patterns:
 * - Use initialProfileFiles (serializable) for profile discovery
 * - Use envelope.data.counts for summary totals (source of truth)
 * - NDJSON events need event:'item' and EngineItemStatus values (to_install/present/installed/failed)
 */

test.describe('Setup Flow - All Already Installed', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await installMockEngine(page, {
      readsDryRunFlag: false,
      apps: [
        { id: 'Discord.Discord', name: 'Discord', status: 'present', reason: 'already_installed' },
        { id: 'Google.Chrome', name: 'Chrome', status: 'present', reason: 'already_installed' },
      ],
    });
    await openApp(page, baseURL);
  });

  test('setup flow loads with profile list and back button', async ({ page }) => {
    await page.locator('[data-testid="intent-setup"]').click();
    await expect(page.locator('[data-testid="setup-flow"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-testid="profile-card-test-profile"]')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="setup-flow-back"]')).toBeVisible();
  });

  test('opening a save starts the look and shows what is here', async ({ page }) => {
    await openSetupOf(page);
    await expect(setupCounts(page)).toContainText('2 already here');
  });

  test('has nothing to press but Done when every app is here', async ({ page }) => {
    await openSetupOf(page);
    await expect(setupCounts(page)).toContainText('2 already here');
    await expect(installButton(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
  });
});

test.describe('Setup Flow - With Failures', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await installMockEngine(page, {
      apps: [
        { id: 'Discord.Discord', name: 'Discord', installs: true },
        { id: 'Google.Chrome', name: 'Chrome', status: 'present', reason: 'already_installed' },
        { id: 'BrokenApp.App', name: 'Broken App', status: 'failed', reason: 'install_failed' },
      ],
    });
    await openApp(page, baseURL);
  });

  test('shows what can come even when one app would fail', async ({ page }) => {
    await openSetupOf(page);
    await expect(setupCounts(page)).toContainText('1 ready');
  });
});

test.describe('Setup Flow - Pending Installs (Preview)', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await installMockEngine(page, {
      apps: [
        { id: 'Notepad++.Notepad++', name: 'Notepad++', installs: true },
        { id: 'Google.Chrome', name: 'Chrome', status: 'present', reason: 'already_installed' },
      ],
    });
    await openApp(page, baseURL);
  });

  test('has one button that says how much comes', async ({ page }) => {
    await openSetupOf(page);
    await expect(setupCounts(page)).toContainText('1 ready');
    await expect(installButton(page)).toHaveText('Install 1 app');
  });
});
