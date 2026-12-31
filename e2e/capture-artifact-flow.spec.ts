import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { installKit } from './helpers/mock-engine';
import { installTauriMock } from './helpers/tauri-mock';
import { bringSettings, openSaveScreen, openSetupPart, runSetup, saveCapture, setupCounts, setupIsReady } from './helpers/ui-mode';

const bundleFixture = JSON.parse(readFileSync(
  fileURLToPath(new URL('./fixtures/capture_v2_bundle.fixture.json', import.meta.url)),
  'utf8',
)) as {
  fileName: string;
  manifestPath: string;
  manifest: {
    version: number;
    name: string;
    apps: unknown[];
    configCaptures: Array<{
      captureId: string;
      moduleId: string;
      configSetId: string;
      sourceInstance: { evidence: { ref: string } };
      payloadRoot: string;
      payloadManifest: Array<{ relativePath: string; size: number; sha256: string }>;
      captureModule: { contentHash: string; snapshotPath: string };
    }>;
  };
  bundleFiles: Record<string, string>;
};

const capturedEvents = readFileSync(
  fileURLToPath(new URL('./fixtures/capture_captured.events.jsonl', import.meta.url)),
  'utf8',
)
  .trim()
  .split(/\r?\n/)
  .map((line) => JSON.parse(line));

const connectedJourneyBundle = Buffer.from(JSON.stringify({
  manifest: bundleFixture.manifest,
  bundleFiles: bundleFixture.bundleFiles,
}));
const connectedCapture = bundleFixture.manifest.configCaptures[0];
const connectedAppRef = connectedCapture.sourceInstance.evidence.ref;
const connectedAppName = connectedAppRef.replace('.', ' ');
const connectedModuleId = connectedCapture.moduleId;
const connectedSettingsDisplayName = `${connectedAppName} preferences`;
const connectedSettingsFileName = connectedCapture.payloadManifest[0].relativePath;
const connectedJourneyTestName = 'keeps the captured bundle connected through settings restore and undo';

async function seedConnectedJourneySettings(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('test:endstate-gui-settings', JSON.stringify({
      dryRunEnabled: false,
      showDetails: true,
    }));
  });
}

async function installConnectedJourneyFixture(page: Page) {
  await page.evaluate(({
    bundleBase64,
    appRef,
    appName,
    moduleId,
    configSetId,
    captureId,
    payloadRoot,
    settingsDisplayName,
    settingsFileName,
  }) => {
    const state = {
      captureBase64: bundleBase64,
      importedBase64: null as string | null,
      keptPath: null as string | null,
      previewArgs: [] as string[][],
      applyArgs: null as string[] | null,
      revertArgs: [] as string[][],
      restoreJournal: null as string | null,
    };
    (window as any).__test_connectedJourney = state;

    const tauri = (window as any).__TAURI__;
    const originalInvoke = tauri.core.invoke;
    const connectedInvoke = async (command: string, args?: Record<string, unknown>) => {
      if (command === 'read_file_base64') {
        if (args?.path !== 'C:\\test\\cache\\capture-v2.zip') {
          throw new Error(`Connected journey read an unexpected capture path: ${String(args?.path)}`);
        }
        return state.captureBase64;
      }
      if (command === 'stage_save_bytes') {
        if (args?.data !== state.captureBase64) {
          throw new Error('Connected journey import did not receive the captured bundle bytes');
        }
        state.importedBase64 = String(args.data);
        return originalInvoke(command, args);
      }
      if (command === 'keep_staged_save') {
        state.keptPath = await originalInvoke(command, args);
        return state.keptPath;
      }
      return originalInvoke(command, args);
    };
    tauri.core.invoke = connectedInvoke;
    tauri.invoke = connectedInvoke;

    const originalEngine = (window as any).__ENDSTATE_MOCK_ENGINE__;
    const result = (envelope: unknown) => ({
      exitCode: 0,
      envelope,
      stdout: JSON.stringify(envelope),
      stderr: '',
      ndjsonEvents: [],
    });
    const appItem = (status: 'to_install' | 'installed') => ({
      version: 1,
      runId: `connected-${status}`,
      timestamp: '2026-07-19T12:00:00Z',
      event: 'item',
      id: appRef,
      driver: 'winget',
      status,
      reason: null,
      name: appName,
    });

    (window as any).__ENDSTATE_MOCK_ENGINE__ = (window as any).__E2E_MOCK_KIT__.engine({
      runEndstateStreaming: async (
        settings: unknown,
        command: string,
        args: string[],
        onEvent: unknown,
        options?: { onNdjsonEvent?: (event: unknown) => void },
      ) => {
        if (command === 'capture') {
          const item = {
            version: 1,
            runId: 'capture-connected',
            timestamp: '2026-07-19T12:00:00Z',
            event: 'item',
            id: appRef,
            driver: 'winget',
            status: 'captured',
            reason: null,
            name: appName,
            message: `Captured ${appName}`,
          };
          options?.onNdjsonEvent?.(item);
          return result({
            success: true,
            data: {
              outputPath: 'C:\\test\\cache\\capture-v2.zip',
              outputFormat: 'zip',
              counts: { totalFound: 1, included: 1, skipped: 0 },
              appsIncluded: [{ id: appRef, name: appName, source: 'winget', excludeId: `winget:${appRef}`, names: [`winget:${appRef}`], moduleIds: [moduleId] }],
              modulesWithoutApp: [],
              configsIncluded: [moduleId],
              configModules: [{
                id: moduleId,
                displayName: settingsDisplayName,
                status: 'captured',
                filesCaptured: 1,
                wingetRefs: [appRef],
              }],
            },
          });
        }
        if (command !== 'apply') {
          return originalEngine.runEndstateStreaming(settings, command, args, onEvent, options);
        }
        if (state.importedBase64 !== state.captureBase64) {
          throw new Error('Connected journey cannot apply before importing the captured bytes');
        }
        if (args[0] !== '--profile' || args[1] !== state.keptPath) {
          throw new Error(`Connected journey apply used the wrong save: ${args.join(' ')}`);
        }

        const isPreview = args.includes('--dry-run');
        const item = appItem(isPreview ? 'to_install' : 'installed');
        options?.onNdjsonEvent?.(item);
        if (isPreview) {
          state.previewArgs.push([...args]);
        } else {
          if (state.previewArgs.length === 0) {
            throw new Error('Connected journey cannot apply before preview');
          }
          if (!args.includes('--enable-restore') || !args.includes('--restore-filter') || !args.includes(moduleId)) {
            throw new Error(`Connected journey live apply omitted settings restore: ${args.join(' ')}`);
          }
          state.applyArgs = [...args];
          state.restoreJournal = 'restore-run-connected';
          options?.onNdjsonEvent?.({
            version: 1,
            runId: state.restoreJournal,
            timestamp: '2026-07-19T12:00:01Z',
            event: 'restore-item',
            module: moduleId,
            id: configSetId,
            status: 'restored',
            reason: null,
          });
        }

        return result({
          success: true,
          error: null,
          data: {
            counts: {
              installed: 1,
              alreadyInstalled: 0,
              failed: 0,
              skippedFiltered: 0,
            },
            items: [item],
            actions: [{ id: appRef, ref: appRef, status: isPreview ? 'to_install' : 'installed' }],
            // The list of modules has files only, so the engine speaks of a saved set here alone.
            restoreEntries: [{ type: 'config-set', module: moduleId, source: `./${payloadRoot}`, captureId, configSetId }],
            configResolutions: [{
              captureId, moduleId, configSetId, targetCandidates: [], resolution: 'direct', reason: null, migrationPath: [], resolvedTargets: [],
              status: isPreview ? 'planned' : 'restored', label: '', message: '', remediation: null,
            }],
            configModuleMap: { [appRef]: moduleId },
            ...(isPreview ? {} : { stateRunId: state.restoreJournal }),
            restoreSummary: isPreview
              ? undefined
              : { total: 1, restored: 1, skipped: 0, failed: 0, backupLocation: 'C:\\test\\backups\\restore-run-connected' },
          },
        });
      },
      runEndstateOnce: async (
        settings: unknown,
        command: string,
        args: string[],
      ) => {
        // What the engine says of a save file is the answer of the engine below.
        if (command === 'profile') return originalEngine.runEndstateOnce(settings, command, args);
        if (command !== 'revert') {
          const streamed = await originalEngine.runEndstateStreaming(settings, command, args);
          return {
            ...streamed,
            success: streamed.exitCode === 0 && streamed.envelope?.success !== false,
            stdout: streamed.stdout ?? JSON.stringify(streamed.envelope),
            stderr: streamed.stderr ?? '',
          };
        }
        if (!state.restoreJournal) {
          throw new Error('Connected journey cannot undo without a live-apply restore journal');
        }
        const dryRun = args.includes('--dry-run');
        if (!dryRun && !state.revertArgs.some((call) => call.includes('--dry-run'))) {
          throw new Error('Connected journey cannot execute undo before its dry-run');
        }
        state.revertArgs.push([...args]);
        const envelope = {
          schemaVersion: '1.0',
          cliVersion: 'test-1.0',
          command: 'revert',
          runId: dryRun ? 'undo-preview-connected' : 'undo-connected',
          timestampUtc: '2026-07-19T12:00:02Z',
          success: true,
          error: null,
          data: {
            dryRun,
            revertedRestoreRunId: state.restoreJournal,
            revertCount: 1,
            skipCount: 0,
            failCount: 0,
            backupLocation: 'C:\\test\\backups\\undo-connected',
            results: [{
              id: `${moduleId}/${configSetId}`,
              targetPath: `C:\\Users\\test\\AppData\\Roaming\\${appName}\\${settingsFileName}`,
              type: 'revert',
              status: dryRun ? 'dry-run' : 'reverted',
              reason: null,
            }],
          },
        };
        return {
          success: true,
          envelope,
          exitCode: 0,
          stdout: JSON.stringify(envelope),
          stderr: '',
        };
      },
    });
  }, {
    bundleBase64: connectedJourneyBundle.toString('base64'),
    appRef: connectedAppRef,
    appName: connectedAppName,
    moduleId: connectedModuleId,
    configSetId: connectedCapture.configSetId,
    captureId: connectedCapture.captureId,
    payloadRoot: connectedCapture.payloadRoot,
    settingsDisplayName: connectedSettingsDisplayName,
    settingsFileName: connectedSettingsFileName,
  });
}

test.describe('capture artifact flow regression', () => {
  test.beforeEach(async ({ page, baseURL }, testInfo) => {
    await installTauriMock(page, { allowUnknownInvokes: true });

    await installKit(page);
    await page.addInitScript((events) => {
      (window as any).__test_applyCalls = [];
      (window as any).__ENDSTATE_MOCK_ENGINE__ = (window as any).__E2E_MOCK_KIT__.engine({
        runEndstateStreaming: async (
          _settings: unknown,
          command: string,
          args: string[],
          _onEvent: unknown,
          options?: { onNdjsonEvent?: (event: unknown) => void },
        ) => {
          if (command === 'capabilities') {
            return {
              exitCode: 0,
              envelope: { success: true, data: { commands: ['capture', 'apply', 'verify', 'report'], features: { captureNames: true } } },
              ndjsonEvents: [],
            };
          }
          if (command === 'report') {
            return { exitCode: 0, envelope: { success: true, data: { hasState: false } }, ndjsonEvents: [] };
          }
          if (command === 'capture') {
            for (const event of events) options?.onNdjsonEvent?.(event);
            await new Promise((resolve) => setTimeout(resolve, 400));
            return {
              exitCode: 0,
              envelope: {
                success: true,
                data: {
                  outputPath: 'C:\\test\\cache\\capture-v2.zip',
                  outputFormat: 'zip',
                  counts: { totalFound: 1, included: 1, skipped: 0 },
                  appsIncluded: [{ id: 'VideoLAN.VLC', name: 'VLC media player', source: 'winget', excludeId: 'winget:VideoLAN.VLC', names: ['winget:VideoLAN.VLC'], moduleIds: ['apps.vlc'] }],
                  modulesWithoutApp: [],
                  configsIncluded: ['apps.vlc'],
                  configModules: [{
                    id: 'apps.vlc',
                    displayName: 'VLC preferences',
                    status: 'captured',
                    filesCaptured: 1,
                    wingetRefs: ['VideoLAN.VLC'],
                  }],
                },
              },
              ndjsonEvents: events,
            };
          }
          if (command === 'apply') {
            if (!args.includes('--dry-run')) {
              throw new Error('Capture import regression test forbids non-dry-run apply');
            }
            (window as any).__test_applyCalls.push([...args]);
            await new Promise((resolve) => setTimeout(resolve, 250));
            if ((window as any).__test_failPreview) {
              throw new Error('Engine rejected capture provenance');
            }
            const item = {
              version: 1,
              runId: 'preview-fixture',
              timestamp: '2026-07-18T12:01:00Z',
              event: 'item',
              id: 'VideoLAN.VLC',
              driver: 'winget',
              status: 'present',
              reason: 'already_installed',
              name: 'VLC media player',
            };
            options?.onNdjsonEvent?.(item);
            return {
              exitCode: 0,
              envelope: {
                success: true,
                data: {
                  dryRun: true,
                  summary: { total: 1, success: 1, skipped: 0, failed: 0 },
                  actions: [{ id: 'vlc', ref: item.id, driver: item.driver, name: item.name, status: item.status, reason: item.reason }],
                },
              },
              ndjsonEvents: [item],
            };
          }
          return { exitCode: 0, envelope: { success: true, data: {} }, ndjsonEvents: [] };
        },
      });
    }, capturedEvents);

    if (testInfo.title === connectedJourneyTestName) {
      await seedConnectedJourneySettings(page);
    }

    await page.goto(baseURL || '/');
    await page.waitForLoadState('networkidle');

    if (testInfo.title === connectedJourneyTestName) {
      await installConnectedJourneyFixture(page);
    }
  });

  test('shows captured apps and settings, then a clear save completion', async ({ page }) => {
    await openSaveScreen(page);
    await expect(page.locator('[data-app]')).toHaveCount(1);
    await expect(page.getByRole('button', { name: '1 with settings', exact: true })).toBeVisible();

    await saveCapture(page);
    await expect(page.getByTestId('save-receipt-contents')).toHaveText('1 app, 1 with settings');
    await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  });

  test(connectedJourneyTestName, async ({ page }) => {
    await openSaveScreen(page);
    await expect(page.getByRole('button', { name: '1 with settings', exact: true })).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await saveCapture(page);
    const download = await downloadPromise;
    const downloadedPath = await download.path();
    expect(download.suggestedFilename()).toMatch(/\.endstate$/);
    expect(downloadedPath).not.toBeNull();
    const downloadedBytes = readFileSync(downloadedPath!);
    expect(downloadedBytes).toEqual(connectedJourneyBundle);

    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByTestId('intent-setup').click();
    await page.locator('[data-testid="drop-zone"] input[type="file"]').setInputFiles({
      name: download.suggestedFilename(),
      mimeType: 'application/zip',
      buffer: downloadedBytes,
    });

    await expect(page.getByText(`Endstate added “${download.suggestedFilename()}”`)).toBeVisible();
    const importedCard = page.getByTestId(`profile-card-${download.suggestedFilename()}`);
    await expect(importedCard.getByText('Just opened', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__test_connectedJourney.previewArgs)).toEqual([]);

    await importedCard.getByRole('button', { name: /Just opened/ }).click();
    await setupIsReady(page);
    await bringSettings(page);
    await openSetupPart(page, /ettings of /);
    // No name comes with a saved set, so its ID has the words.
    await expect(page.getByRole('checkbox', { name: 'Fixture Stable' })).toBeChecked();
    await page.keyboard.press('Escape');
    await runSetup(page);

    await expect(page.getByText(/^Settings came back: /)).toBeVisible();
    await page.getByRole('button', { name: 'Undo the settings' }).click();
    await page.getByText('Show the files').click();
    await expect(page.getByText(connectedSettingsFileName)).toBeVisible();
    await page.getByRole('button', { name: 'Undo the settings' }).click();
    // The setup also installed the app, which an undo of the settings leaves alone.
    await expect(page.getByText('This undo does not cover apps or app preferences.')).toBeVisible();
    await expect(page.getByText('1 setting', { exact: true })).toBeVisible();

    const journey = await page.evaluate(() => (window as any).__test_connectedJourney);
    expect(journey.importedBase64).toBe(connectedJourneyBundle.toString('base64'));
    // Every command gets the save file itself, under the name that it has in the folder.
    const savePath = `C:\\test\\profiles\\${download.suggestedFilename()}`;
    expect(journey.keptPath).toBe(savePath);
    const look = ['--profile', savePath, '--dry-run', '--show-left-out', '--expect-manifest-hash', 'mock-hash'];
    const lists = ['--enable-restore', '--restore-filter', connectedModuleId, '--only', `Fixture.Stable,${connectedModuleId}`];
    expect(journey.previewArgs).toEqual([look, [...look, ...lists]]);
    expect(journey.applyArgs).toEqual(['--profile', savePath, '--expect-manifest-hash', 'mock-hash', ...lists]);
    // The preview, the check right before the undo, and the undo.
    expect(journey.revertArgs).toEqual([['--dry-run'], ['--dry-run'], []]);
  });

  test('imports a v2 capture bundle and waits for explicit setup review', async ({ page }) => {
    const capture = bundleFixture.manifest.configCaptures[0];
    const payloadEntry = capture.payloadManifest[0];
    const payload = bundleFixture.bundleFiles[`${capture.payloadRoot}/${payloadEntry.relativePath}`];
    const moduleSnapshot = bundleFixture.bundleFiles[capture.captureModule.snapshotPath];
    expect(Buffer.byteLength(payload)).toBe(payloadEntry.size);
    expect(createHash('sha256').update(payload).digest('hex')).toBe(payloadEntry.sha256);
    expect(createHash('sha256').update(moduleSnapshot).digest('hex')).toBe(capture.captureModule.contentHash);

    await page.getByTestId('intent-setup').click();
    await page.locator('[data-testid="drop-zone"] input[type="file"]').setInputFiles({
      name: bundleFixture.fileName,
      mimeType: 'application/zip',
      buffer: Buffer.from('mocked capture bundle; the app does not read it, and the stand-in engine takes it'),
    });

    await expect(page.getByText(`Endstate added “${bundleFixture.fileName}”`)).toBeVisible();
    const importedCard = page.getByTestId(`profile-card-${bundleFixture.fileName}`);
    await expect(importedCard.getByText('Just opened', { exact: true })).toBeVisible();
    await expect(setupCounts(page)).toHaveCount(0);

    expect(await page.evaluate(() => (window as any).__test_applyCalls as string[][])).toEqual([]);

    await importedCard.getByRole('button', { name: /Just opened/ }).click();
    await setupIsReady(page);
    await expect(page.getByTestId('setup-flow')).toContainText('This computer has the app from capture-v2');

    const applyCalls = await page.evaluate(() => (window as any).__test_applyCalls as string[][]);
    expect(applyCalls).toEqual([[
      '--profile', `C:\\test\\profiles\\${bundleFixture.fileName}`, '--dry-run', '--show-left-out', '--expect-manifest-hash', 'mock-hash',
    ]]);
  });

  test('keeps a completed import when explicit setup preview rejects the bundle', async ({ page }) => {
    await page.evaluate(() => { (window as any).__test_failPreview = true; });
    await page.getByTestId('intent-setup').click();
    await page.locator('[data-testid="drop-zone"] input[type="file"]').setInputFiles({
      name: bundleFixture.fileName,
      mimeType: 'application/zip',
      buffer: Buffer.from('mocked rejected capture bundle'),
    });

    await expect(page.getByText(`Endstate added “${bundleFixture.fileName}”`)).toBeVisible();
    const importedCard = page.getByTestId(`profile-card-${bundleFixture.fileName}`);
    await expect(importedCard.getByText('Just opened', { exact: true })).toBeVisible();
    await expect(page.getByText(/Failed to import capture-v2\.zip/)).toHaveCount(0);

    await importedCard.getByRole('button', { name: /Just opened/ }).click();
    await expect(page.getByText('Engine rejected capture provenance', { exact: true })).toBeVisible();
    await page.getByTestId('setup-flow-back').click();
    await expect(page.getByTestId(`profile-card-${bundleFixture.fileName}`)).toBeVisible();
    await expect(page.getByText(/Failed to import capture-v2\.zip/)).toHaveCount(0);
  });

  test('stages browser manifest imports through the transactional command', async ({ page }) => {
    await page.getByTestId('intent-setup').click();
    await page.locator('[data-testid="drop-zone"] input[type="file"]').setInputFiles({
      name: 'portable-profile.jsonc',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":1,"name":"portable-profile","apps":[]}'),
    });

    await expect(page.getByText('Endstate added “portable-profile.jsonc”')).toBeVisible();
    const importedCard = page.getByTestId('profile-card-portable-profile');
    await expect(importedCard.getByText('Just opened', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__test_applyCalls as string[][])).toEqual([]);
    const operations = await page.evaluate(() => (window as any).__test_operations as Array<{ type: string }>);
    expect(operations.filter((operation) => operation.type === 'import_profile_text')).toHaveLength(1);
    expect(operations.filter((operation) => operation.type === 'write_text_file')).toHaveLength(0);
  });

  test('shows browser drag acceptance and imports supported files once in supplied order', async ({ page }) => {
    await page.getByTestId('intent-setup').click();
    const dropZone = page.getByTestId('drop-zone');
    const dataTransfer = await page.evaluateHandle(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(
        ['{"version":1,"name":"first-profile","apps":[]}'],
        'first-profile.jsonc',
        { type: 'application/json' },
      ));
      transfer.items.add(new File(
        ['{"version":1,"name":"second-profile","apps":[]}'],
        'second-profile.jsonc',
        { type: 'application/json' },
      ));
      return transfer;
    });

    await dropZone.dispatchEvent('dragenter', { dataTransfer });
    await dropZone.dispatchEvent('dragover', { dataTransfer });
    await expect(dropZone.getByText('Drop to open it', { exact: true })).toBeVisible();

    await dropZone.dispatchEvent('dragleave', { dataTransfer });
    await expect(dropZone.getByText('Drop to open it', { exact: true })).toHaveCount(0);

    await dropZone.dispatchEvent('dragenter', { dataTransfer });
    await dropZone.dispatchEvent('dragover', { dataTransfer });
    await dropZone.dispatchEvent('drop', { dataTransfer });

    await expect(page.getByText('Endstate added “second-profile.jsonc”')).toBeVisible();
    await expect(dropZone.getByText('Drop to open it', { exact: true })).toHaveCount(0);
    const importedPaths = await page.evaluate(() => (
      (window as any).__test_operations as Array<{ type: string; path?: string }>
    )
      .filter((operation) => operation.type === 'import_profile_text')
      .map((operation) => operation.path));
    expect(importedPaths).toEqual([
      'C:\\test\\profiles\\first-profile.jsonc',
      'C:\\test\\profiles\\second-profile.jsonc',
    ]);
    await expect(page.getByTestId('profile-card-second-profile').getByText('Just opened', { exact: true })).toBeVisible();

    await dataTransfer.dispose();
  });
});
