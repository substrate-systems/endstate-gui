import { test, expect, Page } from '@playwright/test';
import { installTauriMock } from './helpers/tauri-mock';
import { TEST_PROFILE_FILE } from './helpers/mock-engine';
import { openApp, previewTestProfile } from './helpers/ui-mode';

/**
 * Engine fault injection (unhappy paths) — launch-readiness lane L4.
 *
 * Proves the GUI can NEVER render an engine crash or a corrupted NDJSON line as
 * success. These specs drive the built-in deterministic mock engine
 * (src/e2e/mock-engine.ts) via its scenario hook — no engine is spawned. The
 * fault scenarios keep app init and the dry-run preview healthy, then inject
 * the fault on the real (non-dry-run) apply so the flow reaches the Apply
 * button first (see getScenarioForCommand in mock-engine.ts).
 */

/** Boot the app into a given fault scenario against the built-in mock engine. */
async function boot(
  page: Page,
  baseURL: string | undefined,
  scenario: string,
): Promise<void> {
  await installTauriMock(page, { initialProfileFiles: [TEST_PROFILE_FILE] });

  // Select the fault scenario for the built-in mock (installed by main.tsx when
  // VITE_E2E=1). We do NOT override __ENDSTATE_MOCK_ENGINE__ — the whole point
  // is to exercise the mock-engine.ts fault code.
  await page.addInitScript((s) => {
    (window as any).__ENDSTATE_E2E_SCENARIO__ = s;
  }, scenario);

  await openApp(page, baseURL);
}

/** Drive the setup flow up to a completed preview so Apply is available. */
async function previewProfile(page: Page): Promise<void> {
  await previewTestProfile(page);
  await expect(page.locator('[data-testid="setup-flow-apply"]')).toBeVisible();
}

test.describe('Engine fault injection — a fault never renders as success', () => {
  test('crash mid-run shows a failure, never a stale "Setup complete"', async ({ page, baseURL }) => {
    await boot(page, baseURL, 'crash_mid_run');
    await previewProfile(page);

    await page.locator('[data-testid="setup-flow-apply"]').click();

    // Engine died with no terminal envelope → the setup card says the result is unknown, never complete.
    await expect(page.getByText('Setup result unknown')).toBeVisible({ timeout: 10000 });
    // The success summary must never appear.
    await expect(page.getByText('Setup complete', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Setup completed with errors')).toHaveCount(0);
    // The flow stays interactive (recovery affordance present; both the header
    // nav and the error card offer a way back).
    await expect(page.getByRole('button', { name: /back to profiles/i }).first()).toBeVisible();
  });

  test('a malformed line mid-stream does not corrupt an otherwise-normal completion', async ({ page, baseURL }) => {
    await boot(page, baseURL, 'malformed_line_then_ok');
    await previewProfile(page);

    await page.locator('[data-testid="setup-flow-apply"]').click();

    // The run recovers from the corrupted line and completes normally.
    await expect(page.getByText('Setup complete', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
    // The raw corrupted NDJSON fragment must never leak into the UI.
    await expect(page.getByText('{"version"', { exact: false })).toHaveCount(0);
    await expect(page.getByText('panic', { exact: false })).toHaveCount(0);
  });
});
