import { test, expect, Page } from '@playwright/test';
import { forceAdvancedMode } from './helpers/ui-mode';
import { installTauriMock } from './helpers/tauri-mock';

/**
 * Recent Runs lists every saved run, newest first, and says how many it shows.
 * The saved runs are the per-run folders the app writes under <profiles>/Runs, read through the
 * host's `list_saved_runs` command; the mock below answers with the name, arguments and reply of that command.
 */

const MODES = ['capture', 'preview', 'apply'] as const;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Run n of a numbered series; the folder name sorts the way the time does. */
function savedRun(n: number) {
  const mode = MODES[n % MODES.length];
  const clock = `T${pad(Math.floor(n / 60))}:${pad(n % 60)}:00`;
  const runId = `2026-01-01${clock.replace(/:/g, '-')}_r${pad(n)}`;
  return {
    runId,
    summary: {
      runId,
      command: mode === 'capture' ? 'capture' : 'apply',
      mode,
      timestamp: `2026-01-01${clock}.000Z`,
      profileName: `run-${pad(n)}`,
      outcome: n % 4 === 0 ? 'failed' : 'success',
      counts: mode === 'capture' ? { captured: n } : { installed: n, alreadyPresent: 1 },
    },
  };
}

async function openReportsWithSavedRuns(page: Page, baseURL: string | undefined, count: number, runsFolderUnreadable = false) {
  await forceAdvancedMode(page);
  const runs = Array.from({ length: count }, (_, i) => savedRun(i + 1));
  await installTauriMock(page);
  await page.addInitScript((saved) => {
    // The app starts by asking the engine for its capabilities and report.
    const engine = (params?: { args?: string[] }) => {
      const command = params?.args?.[0] ?? '';
      const data = command === 'capabilities'
        ? { supportedSchemaVersions: { min: '1.0', max: '1.0' }, commands: ['capabilities', 'apply', 'verify', 'capture', 'report'] }
        : { reports: [] };
      const envelope = { schemaVersion: '1.0', cliVersion: '2.35.6', command, runId: 'e2e', timestampUtc: '2026-01-01T00:00:00Z', success: true, data, error: null };
      return { exitCode: 0, stdout: JSON.stringify(envelope), stderr: '' };
    };
    // The host command: the newest `limit` run summaries and the number of run folders.
    const listSavedRuns = (args?: { runsDirectory?: unknown; summaryFile?: unknown; limit?: unknown }) => {
      if (typeof args?.runsDirectory !== 'string' || typeof args.summaryFile !== 'string' || typeof args.limit !== 'number') {
        throw new Error('invalid args for command `list_saved_runs`');
      }
      if (saved.unreadable) throw new Error('Failed to read the saved runs: permission denied');
      const newest = [...saved.runs].sort((a, b) => b.runId.localeCompare(a.runId)).slice(0, args.limit);
      return { runs: newest, total: saved.runs.length };
    };
    const core = (window as any).__TAURI__.core;
    const mocked = core.invoke;
    core.invoke = async (cmd: string, args?: any) => {
      if (cmd === 'endstate_exec') return engine(args);
      if (cmd === 'list_saved_runs') return listSavedRuns(args);
      if (cmd === 'read_text_file') return `diagnostics of ${args.path}`;
      return mocked(cmd, args);
    };
    (window as any).__TAURI__.invoke = core.invoke;

    // The copy buttons write to the clipboard; keep what they wrote where the test can read it.
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { (window as any).__copied = text; } },
    });

    // Saved runs exist only in the desktop app; the stub makes isTauriRuntime() true.
    (window as any).__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args?: unknown) => core.invoke(cmd, args),
      transformCallback: (cb: Function) => cb,
      unregisterCallback: () => undefined,
    };
  }, { runs, unreadable: runsFolderUnreadable });
  await page.goto(baseURL || '/');
  await page.waitForLoadState('networkidle');
  await page.keyboard.press('Control+k');
  await page.click('text=Go to Reports');
  await expect(page.locator('h2:has-text("Reports")')).toBeVisible({ timeout: 5000 });
}

test.describe('Reports - Recent Runs', () => {
  test('lists every saved run, newest first', async ({ page, baseURL }) => {
    await openReportsWithSavedRuns(page, baseURL, 9);

    const card = page.locator('[data-testid="recent-runs-card"]');
    await expect(card.locator('[data-testid="recent-run-row"]')).toHaveCount(9);
    await expect(card.locator('[data-testid="recent-run-row"]').first()).toContainText('run-09');
    await expect(card.locator('[data-testid="recent-run-row"]').last()).toContainText('run-01');
    await expect(card.locator('[data-testid="recent-runs-count"]')).toHaveText('Captures, previews and setups · 9 runs');
    // Run 8 is a setup: the row says "Setup", the word the setup screen uses.
    await expect(card.locator('[data-testid="recent-run-row"]').filter({ hasText: 'run-08' })).toContainText('Setup');
  });

  test('says how many of the saved runs it shows when there are more than it reads', async ({ page, baseURL }) => {
    await openReportsWithSavedRuns(page, baseURL, 60);

    const card = page.locator('[data-testid="recent-runs-card"]');
    await expect(card.locator('[data-testid="recent-run-row"]')).toHaveCount(50);
    await expect(card.locator('[data-testid="recent-run-row"]').first()).toContainText('run-60');
    await expect(card.locator('[data-testid="recent-runs-count"]')).toHaveText('Showing 50 of 60 captures, previews and setups');
  });

  test('lists each saved run once, with its actions on that row', async ({ page, baseURL }) => {
    await openReportsWithSavedRuns(page, baseURL, 9);

    // A second list of the same runs (an "artifacts" card) would show run-09 twice.
    await expect(page.getByText('run-09')).toHaveCount(1);
    await expect(page.getByText('Run Artifacts')).toHaveCount(0);

    const row = page.locator('[data-testid="recent-run-row"]').filter({ hasText: 'run-09' });
    await row.locator('summary').click();
    await row.getByRole('button', { name: 'Copy diagnostics' }).click();
    const copied = await page.evaluate(() => (window as any).__copied as string);
    expect(copied).toMatch(/^diagnostics of .*_r09[\\/]diagnostics\.txt$/);
  });

  test('says so when the saved runs cannot be read, instead of an empty list', async ({ page, baseURL }) => {
    await openReportsWithSavedRuns(page, baseURL, 3, true);

    const card = page.locator('[data-testid="recent-runs-card"]');
    await expect(card.locator('[data-testid="recent-runs-error"]')).toBeVisible();
    await expect(card.locator('[data-testid="recent-run-row"]')).toHaveCount(0);
    await expect(card).not.toContainText('No recent activity');
  });
});
