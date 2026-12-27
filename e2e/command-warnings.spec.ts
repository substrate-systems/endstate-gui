import { expect, test, type Page } from '@playwright/test';
import { installKit } from './helpers/mock-engine';
import { installTauriMock } from './helpers/tauri-mock';
import { openSetupOf, openSetupPart, runSetup } from './helpers/ui-mode';

const previewMessage = 'Preview warning from the completed dry-run envelope.';
const liveMessage = 'Live warning from the completed apply envelope.';
/** A single sentence stands without its stop on every line. */
const lineOf = (message: string) => message.replace(/\.$/, '');

async function seedDryRunOff(page: Page) {
  await page.addInitScript(() => {
    const key = 'test:endstate-gui-settings';
    const existing = localStorage.getItem(key);
    const settings = existing ? JSON.parse(existing) : {};
    settings.dryRunEnabled = false;
    localStorage.setItem(key, JSON.stringify(settings));
  });
}

async function openSetup(page: Page, includeLiveWarning: boolean) {
  await installTauriMock(page, {
    initialProfileFiles: ['C:\\test\\profiles\\warning-profile.jsonc'],
  });
  await installKit(page);
  await seedDryRunOff(page);

  await page.addInitScript(({ includeLiveWarning, previewMessage, liveMessage }) => {
    (window as any).__LIVE_APPLY_ARGS__ = null;
    (window as any).__ENDSTATE_MOCK_ENGINE__ = (window as any).__E2E_MOCK_KIT__.engine({
      runEndstateStreaming: async (
        _settings: unknown,
        command: string,
        args: string[],
        onEvent: (event: unknown) => void,
        options?: { onNdjsonEvent?: (event: unknown) => void },
      ) => {
        if (command !== 'apply') {
          return { exitCode: 0, envelope: { success: true, data: {} }, ndjsonEvents: [] };
        }

        const isPreview = args.includes('--dry-run');
        if (!isPreview) (window as any).__LIVE_APPLY_ARGS__ = args;
        const item = {
          event: 'item',
          id: 'Git.Git',
          driver: 'winget',
          status: isPreview ? 'to_install' : 'installed',
          reason: isPreview ? 'would_install' : 'installed',
          name: 'Git',
        };

        options?.onNdjsonEvent?.(item);
        onEvent({ type: 'stdout', data: `${JSON.stringify(item)}\n` });

        const data = {
          dryRun: isPreview,
          summary: {
            total: 1,
            success: isPreview ? 0 : 1,
            skipped: 0,
            failed: 0,
          },
          actions: [{
            id: item.id,
            ref: item.id,
            driver: item.driver,
            name: item.name,
            status: item.status,
            reason: item.reason,
            message: '',
            version: '',
            manual: null,
          }],
          ...(isPreview
            ? {
                warnings: [
                  {
                    code: 'two_copies_installed',
                    message: previewMessage,
                    driver: 'chocolatey',
                    ref: 'git.install',
                  },
                ],
              }
            : includeLiveWarning
              ? {
                  warnings: [
                    {
                      code: 'other_copy_installed',
                      message: liveMessage,
                      driver: 'winget',
                      ref: 'Git.Git',
                    },
                  ],
                }
              : {}),
        };

        return {
          exitCode: 0,
          envelope: { success: true, error: null, data },
          stdout: '',
          stderr: '',
          ndjsonEvents: [item],
        };
      },
    });
  }, { includeLiveWarning, previewMessage, liveMessage });

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await openSetupOf(page, 'warning-profile');
}

test.describe('Command warnings', () => {
  test('shows preview warnings and replaces them with warnings from a real apply', async ({ page }) => {
    await openSetup(page, true);

    const note = (text: string) => page.getByRole('button', { name: `See them: ${lineOf(text)}` });
    await expect(note(previewMessage)).toBeVisible();
    await expect((await openSetupPart(page, /Preview warning/)).getByRole('region', { name: 'Command warnings' })).toContainText(lineOf(previewMessage));
    await page.keyboard.press('Escape');

    await runSetup(page);
    await expect(note(liveMessage)).toBeVisible();
    await expect(page.getByText(lineOf(previewMessage))).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__LIVE_APPLY_ARGS__)).not.toContain('--dry-run');
  });

  test('clears stale preview warnings when the live envelope omits warnings', async ({ page }) => {
    await openSetup(page, false);

    await expect(page.getByRole('button', { name: `See them: ${lineOf(previewMessage)}` })).toBeVisible();
    await runSetup(page);
    await expect(page.getByRole('button', { name: /^See them: / })).toHaveCount(0);
  });
});
