import { test, expect } from '@playwright/test';
import { forceAdvancedMode, openSaveScreen, saveButton } from './helpers/ui-mode';
import { installTauriMock } from './helpers/tauri-mock';

/**
 * E2E Regression Test: Capture Details Apps List
 *
 * Prevents regression where capture results show no apps even when
 * appsIncluded exists in the envelope.
 *
 * Save looks for the apps when it opens, and shows each as an icon with its name.
 */
test.describe('Capture Details Apps List - Regression Prevention', () => {
  // Fixture apps matching real engine schema
  const FIXTURE_APPS = [
    { id: '7zip.7zip', source: 'winget' },
    { id: 'Git.Git', source: 'winget' },
    { id: 'Docker.DockerDesktop', source: 'winget' },
    { id: 'Microsoft.VSCode', source: 'winget' },
    { id: 'Notepad++.Notepad++', source: 'winget' },
  ];

  test.beforeEach(async ({ page, baseURL }) => {
    await forceAdvancedMode(page);
    await installTauriMock(page, {
      allowUnknownInvokes: true,
    });

    await page.addInitScript((fixtureApps: typeof FIXTURE_APPS) => {
      (window as any).__ENDSTATE_MOCK_ENGINE__ = {
        runEndstateStreaming: async (settings: any, command: string, args: string[], onEvent: Function, options?: any) => {
          if (command === 'capabilities') {
            return { exitCode: 0, envelope: { success: true, data: { commands: ['capture', 'apply', 'verify', 'report'], features: { captureNames: true } } }, ndjsonEvents: [] };
          }
          if (command === 'report') {
            return { exitCode: 0, envelope: { success: true, data: { hasState: false } }, ndjsonEvents: [] };
          }
          if (command === 'capture') {
            // Return envelope with captured apps
            const envelope = {
              success: true,
              data: {
                outputPath: 'C:\\test\\profiles\\captured.jsonc',
                counts: { totalFound: fixtureApps.length, included: fixtureApps.length, skipped: 0 },
                appsIncluded: fixtureApps.map((a: any) => ({ id: a.id, source: a.source, excludeId: `winget:${a.id}`, names: [`winget:${a.id}`], moduleIds: [] })),
                modulesWithoutApp: [],
              },
            };
            return { exitCode: 0, envelope, ndjsonEvents: [] };
          }
          return { exitCode: 0, envelope: { success: true, data: {} }, ndjsonEvents: [] };
        }
      };
    }, FIXTURE_APPS);

    await page.goto(baseURL || '/');
    await page.waitForLoadState('networkidle');
  });

  test('REGRESSION: Save shows every app of appsIncluded (not an empty state)', async ({ page }) => {
    await openSaveScreen(page);
    await expect(page.getByRole('heading', { name: `Save ${FIXTURE_APPS.length} apps` })).toBeVisible();
    await expect(page.locator('[data-app]')).toHaveCount(FIXTURE_APPS.length);
  });

  test('Save says how many apps it holds, and which package each one is', async ({ page }) => {
    await openSaveScreen(page);
    await expect(page.getByRole('button', { name: `${FIXTURE_APPS.length} to save` })).toBeVisible();
    await page.locator('[data-app]').first().click();
    await expect(page.getByRole('dialog')).toContainText('7zip.7zip');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-app]').first()).toBeFocused();
    await expect(saveButton(page)).toBeEnabled();
  });
});
