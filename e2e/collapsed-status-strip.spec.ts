import { test, expect } from '@playwright/test';
import { installKit } from './helpers/mock-engine';
import { installTauriMock } from './helpers/tauri-mock';
import { openSetupOf, setupCounts } from './helpers/ui-mode';

/**
 * Flow Results Display Tests (replaces Collapsed Status Strip tests)
 *
 * The app was refactored from collapsible accordion cards with status strips
 * to full-page flows (IntentLanding -> SaveFlow / SetupFlow).
 *
 * There are no collapsed cards, status strips, or card dividers.
 * These tests verify the equivalent behavior:
 *   1) Set up shows what the look found
 *   2) The way back forgets it
 *   3) Layout is consistent across flows
 *
 * NOTE: Uses initialProfileFiles (serializable) instead of function-based
 * custom handlers, since Playwright's addInitScript serializes arguments
 * as JSON and functions are dropped.
 */
test.describe('Flow Results Display', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await installTauriMock(page, {
      initialProfileFiles: ['C:\\test\\profiles\\test-profile.jsonc'],
    });
    await installKit(page);

    await page.addInitScript(() => {
      (window as any).__ENDSTATE_MOCK_ENGINE__ = (window as any).__E2E_MOCK_KIT__.engine({
        runEndstateStreaming: async (settings: any, command: string, args: string[], onEvent: Function, options?: any) => {
          if (command === 'capabilities') {
            return { exitCode: 0, envelope: { success: true, data: { commands: ['capture', 'apply', 'verify', 'report'] } }, ndjsonEvents: [] };
          }
          if (command === 'report') {
            return { exitCode: 0, envelope: { success: true, data: { hasState: false } }, ndjsonEvents: [] };
          }
          if (command === 'apply') {
            const isDryRun = args.includes('--dry-run');
            const items = [
              { id: 'app-1', driver: 'winget', status: 'ok', reason: isDryRun ? 'would_install' : 'installed', name: 'Test App 1' },
              { id: 'app-2', driver: 'winget', status: 'ok', reason: 'already_installed', name: 'Test App 2' },
            ];

            for (const item of items) {
              if (options?.onNdjsonEvent) {
                options.onNdjsonEvent(item);
              }
              if (onEvent) {
                onEvent({ type: 'stdout', data: JSON.stringify(item) + '\n' });
              }
              await new Promise(r => setTimeout(r, 10));
            }

            return {
              exitCode: 0,
              envelope: {
                success: true,
                data: {
                  dryRun: isDryRun,
                  installed: isDryRun ? 1 : 1,
                  alreadyPresent: 1,
                  failed: 0,
                  items,
                  // The real engine always sends actions[]; the counts come from them.
                  actions: [
                    { id: 'app-1', driver: 'winget', ref: 'Vendor.TestApp1', status: isDryRun ? 'to_install' : 'installed', reason: '', message: '' },
                    { id: 'app-2', driver: 'winget', ref: 'Vendor.TestApp2', status: 'present', reason: 'already_installed', message: '' },
                  ],
                }
              },
              ndjsonEvents: items,
            };
          }
          return { exitCode: 0, envelope: { success: true, data: {} }, ndjsonEvents: [] };
        }
      });
    });

    await page.goto(baseURL || '/');
    await page.waitForLoadState('networkidle');
  });

  test('shows what the look found', async ({ page }) => {
    await openSetupOf(page);
    // The counts are also about an app that has no event.
    await expect(setupCounts(page)).toContainText('1 ready');
    await expect(setupCounts(page)).toContainText('1 already here');
  });

  test('forgets the setup on the way back to the saves and to the start', async ({ page }) => {
    await openSetupOf(page);
    await page.getByTestId('setup-flow-back').click();
    await expect(setupCounts(page)).toHaveCount(0);
    await expect(page.getByTestId('profile-card-test-profile')).toBeVisible();

    await page.getByTestId('setup-flow-back').click();
    await expect(page.getByTestId('intent-setup')).toBeVisible();
    await page.getByTestId('intent-setup').click();
    await expect(page.getByTestId('profile-card-test-profile')).toBeVisible({ timeout: 10000 });
    await expect(setupCounts(page)).toHaveCount(0);
  });
});

test.describe('Flow layout consistency', () => {
  test('save flow has consistent layout structure', async ({ page, baseURL }) => {
    await installTauriMock(page, {
      initialProfileFiles: ['C:\\test\\profiles\\test-profile.jsonc'],
    });

    await page.addInitScript(() => {
      (window as any).__ENDSTATE_MOCK_ENGINE__ = {
        runEndstateStreaming: async (settings: any, command: string) => {
          if (command === 'capabilities') {
            return { exitCode: 0, envelope: { success: true, data: { commands: ['capture', 'apply', 'verify', 'report'] } }, ndjsonEvents: [] };
          }
          if (command === 'report') {
            return { exitCode: 0, envelope: { success: true, data: { hasState: false } }, ndjsonEvents: [] };
          }
          return { exitCode: 0, envelope: { success: true, data: {} }, ndjsonEvents: [] };
        }
      };
    });

    await page.goto(baseURL || '/');
    await page.waitForLoadState('networkidle');

    // Navigate to save flow
    await expect(page.locator('[data-testid="intent-save"]')).toBeVisible({ timeout: 10000 });
    await page.locator('[data-testid="intent-save"]').click();
    await expect(page.locator('[data-testid="save-flow"]')).toBeVisible({ timeout: 5000 });

    // Verify layout elements
    await expect(page.locator('header:has-text("Save this computer")')).toBeVisible();
    await expect(page.locator('[data-testid="save-flow-back"]')).toBeVisible();
    await expect(page.locator('[data-testid="save-flow"] h1')).toBeVisible();
  });

  test('setup flow has consistent layout structure', async ({ page, baseURL }) => {
    await installTauriMock(page, {
      initialProfileFiles: ['C:\\test\\profiles\\test-profile.jsonc'],
    });

    await page.addInitScript(() => {
      (window as any).__ENDSTATE_MOCK_ENGINE__ = {
        runEndstateStreaming: async (settings: any, command: string) => {
          if (command === 'capabilities') {
            return { exitCode: 0, envelope: { success: true, data: { commands: ['capture', 'apply', 'verify', 'report'] } }, ndjsonEvents: [] };
          }
          if (command === 'report') {
            return { exitCode: 0, envelope: { success: true, data: { hasState: false } }, ndjsonEvents: [] };
          }
          return { exitCode: 0, envelope: { success: true, data: {} }, ndjsonEvents: [] };
        }
      };
    });

    await page.goto(baseURL || '/');
    await page.waitForLoadState('networkidle');

    // Navigate to setup flow
    await expect(page.locator('[data-testid="intent-setup"]')).toBeVisible({ timeout: 10000 });
    await page.locator('[data-testid="intent-setup"]').click();
    await expect(page.locator('[data-testid="setup-flow"]')).toBeVisible({ timeout: 5000 });

    // Verify layout elements
    await expect(page.locator('h2:has-text("Set up this computer")')).toBeVisible();
    await expect(page.locator('[data-testid="setup-flow-back"]')).toBeVisible();
    // Profile card should be visible (wait for async discovery)
    await expect(page.locator('[data-testid="profile-card-test-profile"]')).toBeVisible({ timeout: 10000 });
  });
});
