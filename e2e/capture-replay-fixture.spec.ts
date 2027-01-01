import { test, expect } from '@playwright/test';
import { forceAdvancedMode, openSaveScreen, saveButton } from './helpers/ui-mode';
import { installTauriMock } from './helpers/tauri-mock';

/**
 * E2E Test: Capture Golden Replay Fixture
 *
 * Tests deterministic replay of real NDJSON events from fixture data.
 * Verifies:
 * 1. Event replay produces correct app events
 * 2. Capture results render apps list inline in SaveFlow (not empty)
 * 3. Counters match fixture data
 *
 * Updated for ADR-001 intent-based UI:
 * - Old path: button:has-text("Capture computer") -> overview-card-capture -> action-details-modal
 * - New path: intent-save -> the look starts by itself -> icons in SaveFlow
 */
test.describe('Capture Golden Replay Fixture', () => {
  const FIXTURE_APPS = [
    { id: 'Mozilla.Firefox', driver: 'winget', source: 'winget' },
    { id: 'Google.Chrome', driver: 'winget', source: 'winget' },
    { id: 'Microsoft.VisualStudioCode', driver: 'winget', source: 'winget' },
    { id: 'Notepad++.Notepad++', driver: 'winget', source: 'winget' },
    { id: '9WZDNCRFJ3PZ', driver: 'winget', source: 'msstore' },
  ];

  test.beforeEach(async ({ page, baseURL }) => {
    await forceAdvancedMode(page);
    await installTauriMock(page, {
      allowUnknownInvokes: true,
    });

    await page.addInitScript((apps: typeof FIXTURE_APPS) => {
      (window as any).__ENDSTATE_E2E_SCENARIO__ = 'capture_ok_replay';

      // Mock engine that simulates capture with 5 apps
      (window as any).__ENDSTATE_MOCK_ENGINE__ = {
        runEndstateStreaming: async (settings: any, command: string, args: string[], onEvent: Function, options?: any) => {
          if (command === 'capabilities') {
            return { exitCode: 0, envelope: { success: true, data: { commands: ['capture', 'apply', 'verify', 'report'], features: { captureNames: true } } }, ndjsonEvents: [] };
          }
          if (command === 'report') {
            return { exitCode: 0, envelope: { success: true, data: { hasState: false } }, ndjsonEvents: [] };
          }
          if (command === 'capture') {
            const emit = (event: Record<string, unknown>) => {
              options?.onNdjsonEvent?.({
                version: 1,
                runId: 'capture-delayed-store',
                timestamp: new Date().toISOString(),
                ...event,
              });
            };

            emit({ event: 'phase', phase: 'capture' });
            emit({ event: 'progress', phase: 'capture', stage: 'inventory' });

            // Hold the inventory stage through the deliberately delayed first
            // item so the stage-only progress copy is reliably observable
            // before any item arrives. A real package-manager run can spend
            // many seconds enumerating installed apps, so a visible inventory
            // window is contract-faithful, not artificial.
            await new Promise(resolve => setTimeout(resolve, 1500));

            emit({ event: 'progress', phase: 'capture', stage: 'settings' });
            for (const app of apps) {
              emit({
                event: 'item',
                id: app.id,
                driver: app.driver,
                status: 'present',
                reason: 'detected',
              });
              if (onEvent) {
                onEvent({ type: 'stderr', data: JSON.stringify({ event: 'item', id: app.id, driver: app.driver }) + '\n' });
              }
            }
            emit({ event: 'progress', phase: 'capture', stage: 'packaging' });

            // Return envelope with captured apps
            const envelope = {
              success: true,
              data: {
                outputPath: 'C:\\test\\profiles\\captured.jsonc',
                counts: { totalFound: 5, included: 5, skipped: 0 },
                appsIncluded: apps.map(a => ({ id: a.id, source: a.source, excludeId: `${a.source}:${a.id}`, names: [`${a.source}:${a.id}`], moduleIds: [] })),
                modulesWithoutApp: [],
                warnings: [{
                  code: 'store_version_unpinned',
                  message: '1 Store app captured without a version pin',
                  driver: 'winget',
                  source: 'msstore',
                }],
              },
            };

            return { exitCode: 0, envelope, ndjsonEvents: apps.map(a => ({ event: 'item', ...a })) };
          }
          return { exitCode: 0, envelope: { success: true, data: {} }, ndjsonEvents: [] };
        }
      };
    }, FIXTURE_APPS);

    await page.goto(baseURL || '/');
    await page.waitForLoadState('networkidle');
  });

  test('Replay fixture produces non-empty apps list in capture results', async ({ page }) => {
    await page.getByTestId('intent-save').click();
    // Progress is visible before the deliberately delayed first item.
    await expect(page.getByRole('heading', { level: 1, name: 'Finding your apps' })).toBeVisible();
    await expect(page.locator('[data-look-card=apps]')).toContainText(/Looking for your apps\s*\d+ s/);

    await expect(page.getByRole('heading', { name: 'Save 5 apps' })).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-app="Mozilla.Firefox"], [data-app][aria-label^="Mozilla.Firefox"]')).toHaveCount(1);
    await expect(saveButton(page)).toBeEnabled();
  });

  test('Replay fixture names the store of an app', async ({ page }) => {
    await openSaveScreen(page);
    await expect(page.getByRole('button', { name: '5 to save' })).toBeVisible();
    const sources: string[] = [];
    for (const tile of await page.locator('[data-app]').all()) {
      await tile.click();
      sources.push(await page.getByRole('dialog').innerText());
      await page.keyboard.press('Escape');
    }
    expect(sources.filter((text) => text.includes('Microsoft Store'))).toHaveLength(1);
  });
});
