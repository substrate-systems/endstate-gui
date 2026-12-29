import { test, expect, type Page } from '@playwright/test';
import { installEngineMocks } from './helpers/mock-engine';
import { bringSettings, openApp, openSetupOf, openSetupPart, runSetup } from './helpers/ui-mode';

/**
 * E2E for the Setup-flow activity feed restore/app row presentation.
 *
 * Streams a mocked apply+verify lifecycle that reproduces the user's screenshot:
 *  - a legacy config-restore item (raw `/copy:` spec, module empty) that
 *    transitions restoring -> restored,
 *  - module-lane restore items that end skipped_up_to_date,
 *    skipped_missing_source and failed, and
 *  - one app streamed under its winget `ref` across apply and verify while the
 *    envelope action is keyed by the manifest `id` (ref != id).
 *
 * Events are contract-shaped (version/runId/timestamp + full field set) per
 * streaming-events golden discipline. The envelope carries no restore summary,
 * like the real engine's.
 */

async function installRestoreMock(page: Page, options: { dryRunSetting: boolean }) {
  await installEngineMocks(page, {
    settings: { dryRunEnabled: options.dryRunSetting, dryRunDefaultCorrected: true },
  });

  await page.addInitScript(() => {
    const kit = (window as any).__E2E_MOCK_KIT__;
    const TS = '2025-01-01T00:00:00.000Z';
    // Inlined here: addInitScript runs in the browser, so module-scope consts
    // from the test file are not in scope.
    const RESTORE_SPEC =
      'copy:./configs/notepad-plus-plus/contextMenu.xml->%APPDATA%/Notepad++/contextMenu.xml';
    const restoreModules = [
      { id: 'apps.notepad-plus-plus', displayName: 'Notepad++', entryCount: 1 },
      { id: 'apps.vscode', displayName: 'Visual Studio Code', entryCount: 2 },
      { id: 'apps.windows-terminal', displayName: 'Windows Terminal', entryCount: 1 },
    ];
    const moduleItems = [
      { module: 'vscode', file: 'settings.json', status: 'skipped_up_to_date', reason: 'already_up_to_date', message: 'target settings are already current' },
      { module: 'vscode', file: 'keybindings.json', status: 'skipped_missing_source', reason: 'source_missing', message: 'optional settings source is missing' },
      { module: 'windows-terminal', file: 'settings.json', status: 'failed', reason: 'restore_failed', message: 'The file is in use by another program' },
    ];

    (window as any).__ENDSTATE_MOCK_ENGINE__ = kit.engine({
      runEndstateStreaming: async (
        _settings: any,
        command: string,
        args: string[],
        onEvent: Function,
        options?: any,
      ) => {
        const startup = kit.startup(command);
        if (startup) return startup;

        const isDryRun = args.includes('--dry-run');
        // The first look at a setup restores nothing, so it has no filter. The
        // preview of the chosen settings and a dry-run Apply have one.
        const isPreview = isDryRun && !args.includes('--restore-filter');
        const emit = kit.emitter(onEvent, options, 10);

        if (isPreview) {
          // Preview: one installable app + restorable settings modules so the
          // "apps and settings" option and module checkboxes appear.
          await emit({ version: 1, runId: 'preview', timestamp: TS, event: 'item', id: 'WinDirStat.WinDirStat', driver: 'winget', status: 'to_install', reason: 'would_install', name: 'WinDirStat' });
          return kit.result({
            dryRun: true,
            summary: { total: 1, success: 0, skipped: 0, failed: 0 },
            actions: [
              { id: 'windirstat', ref: 'WinDirStat.WinDirStat', driver: 'winget', name: 'WinDirStat', status: 'to_install', reason: 'would_install', message: '', version: '', manual: null },
            ],
            restoreModulesAvailable: restoreModules,
            configModuleMap: {},
          });
        }

        // Apply: app streams under its winget ref across apply+verify; envelope
        // action is keyed by the manifest id (ref != id). Each restore item
        // transitions restoring -> terminal. A dry run skips install and verify
        // and still reports `restored` for an item it would restore.
        if (!isDryRun) {
          await emit({ version: 1, runId: 'apply', timestamp: TS, event: 'phase', phase: 'apply' });
          await emit({ version: 1, runId: 'apply', timestamp: TS, event: 'item', id: 'WinDirStat.WinDirStat', driver: 'winget', status: 'installing', reason: '', name: 'WinDirStat' });
          await emit({ version: 1, runId: 'apply', timestamp: TS, event: 'item', id: 'WinDirStat.WinDirStat', driver: 'winget', status: 'installed', reason: '', name: 'WinDirStat' });
        }
        await emit({ version: 1, runId: 'apply', timestamp: TS, event: 'restore-item', id: RESTORE_SPEC, module: '', restorer: 'copy', source: './configs/notepad-plus-plus/contextMenu.xml', target: '%APPDATA%/Notepad++/contextMenu.xml', status: 'restoring', reason: null, backupPath: null, targetExisted: true, message: '' });
        await emit({ version: 1, runId: 'apply', timestamp: TS, event: 'restore-item', id: RESTORE_SPEC, module: '', restorer: 'copy', source: './configs/notepad-plus-plus/contextMenu.xml', target: '%APPDATA%/Notepad++/contextMenu.xml', status: 'restored', reason: null, backupPath: null, targetExisted: true, message: 'restored successfully' });
        for (const item of moduleItems) {
          const restoreItem = {
            version: 1, runId: 'apply', timestamp: TS, event: 'restore-item',
            id: `${item.module}/${item.file}`, module: item.module, restorer: 'copy',
            source: `./configs/${item.module}/${item.file}`, target: `%APPDATA%/${item.module}/${item.file}`,
            backupPath: null, targetExisted: true,
          };
          await emit({ ...restoreItem, status: 'restoring', reason: null, message: '' });
          await emit({ ...restoreItem, status: item.status, reason: item.reason, message: item.message });
        }
        if (!isDryRun) {
          await emit({ version: 1, runId: 'apply', timestamp: TS, event: 'phase', phase: 'verify' });
          await emit({ version: 1, runId: 'apply', timestamp: TS, event: 'item', id: 'WinDirStat.WinDirStat', driver: 'winget', status: 'present', reason: '', name: 'WinDirStat' });
          await emit({ version: 1, runId: 'apply', timestamp: TS, event: 'summary', phase: 'verify', total: 1, success: 1, skipped: 0, failed: 0 });
        }

        return kit.result({
          dryRun: isDryRun,
          ...(isDryRun ? {} : { stateRunId: 'setup-run' }),
          summary: { total: 1, success: isDryRun ? 0 : 1, skipped: 0, failed: 0 },
          actions: [
            { id: 'windirstat', ref: 'WinDirStat.WinDirStat', driver: 'winget', name: 'WinDirStat', status: isDryRun ? 'to_install' : 'installed', reason: isDryRun ? 'would_install' : '', message: isDryRun ? '' : 'Installed successfully', version: '2.7.0', manual: null },
          ],
          restoreModulesAvailable: restoreModules,
          configModuleMap: {},
        });
      },
    });
  });

  await openApp(page);
}

async function applyWithSettings(page: Page) {
  await openSetupOf(page);
  await bringSettings(page);
  await runSetup(page);
}
/** What came of the settings, app by app, behind their line. */
const settingRows = (page: Page) => openSetupPart(page, /the other settings/);

test.describe('Setup activity feed — restore & app row presentation', () => {
  test('restore rows are friendly and single, app rows do not duplicate across phases', async ({ page }) => {
    await installRestoreMock(page, { dryRunSetting: false });
    await applyWithSettings(page);
    // The app streamed under its package in two phases, and the last answer names it by its id in the setup.
    await expect(page.getByRole('button', { name: /^WinDirStat, / })).toHaveCount(1);

    // One line for a file, below the name of its app, and never the instruction to copy it.
    const rows = await settingRows(page);
    await expect(page.locator('text=/\\/copy:/')).toHaveCount(0);
    await expect(page.locator('text=/->%APPDATA%/')).toHaveCount(0);
    await expect(rows.getByRole('listitem').filter({ hasText: 'Notepad++' })).toHaveText('Notepad++“contextMenu.xml” came back');
  });

  // The header used to fold "not in saved setup" into a skipped count it never
  // showed, while the row itself read a warning MISSING.
  test('a mixed restore run says a loss in its first line, and each other outcome by app', async ({ page }) => {
    await installRestoreMock(page, { dryRunSetting: false });
    await applyWithSettings(page);

    await expect(page.getByText('Some settings did not come back')).toBeVisible();
    await expect(page.getByText(/^Settings of Windows Terminal did not come back\. Set up again to try once more\./)).toBeVisible();
    await expect(page.getByText('Endstate could not write “settings.json”. The list says why', { exact: true })).toBeVisible();
    // A run that brought a setting back offers to undo it (the dry-run case below relies on this).
    await expect(page.getByRole('button', { name: 'Undo the settings' })).toBeVisible();
    const rows = (await settingRows(page)).getByRole('listitem');

    // The loss stands in its own line, so the list has only the others.
    await expect(rows).toHaveText(['Notepad++“contextMenu.xml” came back', 'Visual Studio Code“settings.json” was already here“keybindings.json” is not in the save']);
    await expect(page.getByText(/^(RESTORED|UP TO DATE|NOT IN SETUP|MISSING|FAILED)$/)).toHaveCount(0);
  });

  // The engine reports `restored` per item in a dry run, so a row labelled from
  // the item alone told the user a preview had restored their settings.
  test('a dry run never shows a restore row as restored', async ({ page }) => {
    await installRestoreMock(page, { dryRunSetting: true });
    await applyWithSettings(page);

    // A try with a failed row is still a try; it never claims a setup, and there is nothing to undo.
    await expect(page.getByRole('heading', { name: 'This was only a try, and it found problems' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo the settings' })).toHaveCount(0);
    const rows = await settingRows(page);
    await expect(rows.getByText('“contextMenu.xml” would come back')).toHaveCount(1);
    await expect(rows.getByText(/ came back$/)).toHaveCount(0);
    await expect(page.getByText(/\b\d+ restored\b/)).toHaveCount(0);
  });
});
