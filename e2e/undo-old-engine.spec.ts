import { test, expect } from './fixtures/tauri';
import { forceAdvancedMode } from './helpers/ui-mode';

/**
 * An engine that does not list `--dry-run` under `commands.revert.flags` runs
 * the REAL revert when asked for a preview, so the app must not send one.
 */
test('undo does not preview, and nothing is reverted, on an engine without revert --dry-run', async ({ page }) => {
  await forceAdvancedMode(page);
  await page.addInitScript(() => {
    const calls: string[][] = [];
    (window as any).__test_engineCalls = calls;
    const ok = (data: unknown) => ({
      success: true,
      envelope: { success: true, schemaVersion: '1.0', cliVersion: 'old', command: 'x', runId: 'r', timestampUtc: '', data, error: null },
      stdout: '',
      stderr: '',
      exitCode: 0,
      ndjsonEvents: [],
    });
    const run = async (_settings: unknown, command: string, args: string[]) => {
      calls.push([command, ...args]);
      if (command === 'capabilities') return ok({ commands: { apply: { flags: [] }, revert: { flags: [] } } });
      return ok({});
    };
    (window as any).__ENDSTATE_MOCK_ENGINE__ = { runEndstateOnce: run, runEndstateStreaming: run };
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');

  await page.getByRole('button', { name: /Set up this computer/ }).click();
  await page.getByRole('button', { name: 'Undo changes' }).click();

  await expect(page.getByText(/cannot preview an undo/i)).toBeVisible();
  const calls = await page.evaluate(() => (window as any).__test_engineCalls as string[][]);
  expect(calls.some((call) => call[0] === 'revert')).toBe(false);
});
