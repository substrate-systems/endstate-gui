import { test, expect } from '@playwright/test';
import { seedProfileSettings, forceDefaultMode, forceAdvancedMode, goToApplyPage } from './helpers/ui-mode';
import { installKit } from './helpers/mock-engine';
import { installTauriMock } from './helpers/tauri-mock';

test.describe('UX Hardening - Folder Modal', () => {
  test.beforeEach(async ({ page }) => {
    await forceDefaultMode(page);
    await seedProfileSettings(page);
    
    // Seed showDetails setting so the "Open folder" button is visible in the setup flow
    await page.addInitScript(() => {
      const existingSettings = localStorage.getItem('test:endstate-gui-settings') || localStorage.getItem('endstate-gui-settings');
      const settings = existingSettings ? JSON.parse(existingSettings) : {};
      settings.showDetails = true;
      localStorage.setItem('test:endstate-gui-settings', JSON.stringify(settings));
      localStorage.setItem('endstate-gui-settings', JSON.stringify(settings));
    });
    
    // Set __TAURI__ mock to load profiles. openFolder still returns web fallback because
    // isTauriRuntime() returns false when hasTestMock() is true (test mock detection).
    await installTauriMock(page, {
      enableEventListeners: true,
      allowUnknownInvokes: true,
      initialProfileFiles: ['C:\\test\\profiles\\test-profile.jsonc'],
      invoke: {
        validate_profile: () => ({ valid: true, errors: [], summary: { name: 'test-profile', version: 1, appCount: 0 } }),
      }
    });
    await installKit(page);

    await page.addInitScript(() => {
      (window as any).__ENDSTATE_MOCK_ENGINE__ = (window as any).__E2E_MOCK_KIT__.engine({
        runEndstateStreaming: async (settings: any, command: string, args: string[], onEvent?: Function) => {
          if (command === 'capabilities') {
            return {
              exitCode: 0,
              stdout: '',
              stderr: '',
              envelope: { success: true, data: { commands: ['capture', 'apply', 'verify'], version: '1.0.0' } },
              ndjsonEvents: [],
            };
          }
          if (command === 'report') {
            return {
              exitCode: 0,
              stdout: '',
              stderr: '',
              envelope: { success: true, data: { hasState: false } },
              ndjsonEvents: [],
            };
          }
          return { exitCode: 0, stdout: '{}', stderr: '', envelope: { success: true, data: {} }, ndjsonEvents: [] };
        },
      });
    });
  });

  test('folder modal appears in web mode (no alert)', async ({ page }) => {
    // Listen for any alert dialogs (should NOT happen)
    let alertFired = false;
    page.on('dialog', async dialog => {
      alertFired = true;
      await dialog.dismiss();
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Wait for app to be ready - use heading role which is stable across UI modes
    await expect(page.getByRole('heading', { name: 'Endstate' })).toBeVisible({ timeout: 5000 });

    // Navigate to setup flow where the "Open folder" button lives
    const intentSetup = page.locator('[data-testid="intent-setup"]');
    await expect(intentSetup).toBeVisible({ timeout: 5000 });
    await intentSetup.click();
    await expect(page.locator('[data-testid="setup-flow"]')).toBeVisible({ timeout: 5000 });

    const openFolderButton = page.getByRole('button', { name: /Open the folder$/ });
    await expect(openFolderButton).toBeVisible({ timeout: 3000 });
    await openFolderButton.click();

    // Folder path modal should appear (web mode fallback)
    const folderModal = page.locator('[data-testid="folder-path-modal"]');
    await expect(folderModal).toBeVisible({ timeout: 3000 });

    // Modal should show the path input
    const pathInput = folderModal.locator('[data-testid="folder-path-input"]');
    await expect(pathInput).toBeVisible();

    // Verify no alert was triggered
    expect(alertFired).toBe(false);

    // Close button should work (use .first() to avoid matching X button)
    await folderModal.getByRole('button', { name: 'Close' }).first().click();
    await expect(folderModal).not.toBeVisible();
  });
});
