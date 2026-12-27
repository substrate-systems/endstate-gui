import { test, expect } from '@playwright/test';
import { installMockEngine } from './helpers/mock-engine';
import { installButton, openApp, openSetupOf, setupCounts } from './helpers/ui-mode';

/**
 * E2E tests for Setup Details UX:
 * - Preview results show inline in SetupFlow
 * - Status labels are readable and not truncated
 * - Failure states render correctly
 */

// These mocks stream the same items on every run and never read --dry-run.
const ENGINE = { capabilities: ['capture', 'apply', 'report'], readsDryRunFlag: false };

test.describe('Setup Flow UX - Already Installed Results', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await installMockEngine(page, {
      ...ENGINE,
      apps: [{ id: 'App1', name: 'App1', status: 'present', reason: 'already_installed' }],
    });
    await openApp(page, baseURL);
  });

  test('Preview results show inline with readable status labels', async ({ page }) => {
    await openSetupOf(page);
    await expect(setupCounts(page)).toContainText('1 already here');
    await expect(page.getByRole('button', { name: /^App1, already here/ })).toBeVisible();
  });
});

test.describe('Setup Flow UX - Would Install Results', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await installMockEngine(page, {
      ...ENGINE,
      apps: [{ id: 'TestApp.App', name: 'TestApp', status: 'to_install', reason: 'would_install' }],
    });
    await openApp(page, baseURL);
  });

  test('says in whole words that the app is ready', async ({ page }) => {
    await openSetupOf(page);
    await expect(setupCounts(page)).toContainText('1 ready');
    await expect(page.getByRole('button', { name: /^TestApp, ready/ })).toBeVisible();
    await expect(installButton(page)).toBeVisible();
  });
});

test.describe('Setup Flow UX - Failure Status', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await installMockEngine(page, {
      ...ENGINE,
      applyOutcome: { exitCode: 1, success: true },
      apps: [{ id: 'FailingApp.App', name: 'Failing App', status: 'failed', reason: 'install_failed', message: 'Package not found' }],
    });
    await openApp(page, baseURL);
  });

  test('shows the app also when the look failed for it', async ({ page }) => {
    await openSetupOf(page);
    await expect(page.getByRole('button', { name: /^Failing App, / })).toBeVisible();
  });
});
