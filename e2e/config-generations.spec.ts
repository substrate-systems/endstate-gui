import { test, expect } from '@playwright/test';
import { installKit } from './helpers/mock-engine';
import { installTauriMock } from './helpers/tauri-mock';
import { bringSettings, installButton, openSetupOf, openSetupPart, runSetup, setupResult } from './helpers/ui-mode';

test.describe('configuration generations', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await installTauriMock(page, {
      initialProfileFiles: ['C:\\test\\profiles\\generation-profile.jsonc'],
    });
    await installKit(page);

    await page.addInitScript(() => {
      localStorage.setItem('test:endstate-gui-settings', JSON.stringify({
        dryRunEnabled: false,
        showDetails: true,
      }));
      (window as any).__CONFIG_GENERATION_APPLY_ARGS__ = null;
      (window as any).__CONFIG_GENERATION_FAIL_WITH_DATA__ = false;
      (window as any).__CONFIG_GENERATION_PREVIEW_FAIL_WITH_DATA__ = false;

      const resolution = (overrides: Record<string, unknown>) => ({
        moduleId: 'apps.photoshop',
        configSetId: 'preferences',
        targetCandidates: [],
        reason: null,
        migrationPath: [],
        resolvedTargets: [],
        status: 'skipped',
        label: 'Engine compatibility result',
        message: 'Engine compatibility message',
        remediation: null,
        ...overrides,
      });

      // The save has two versions of one set, and this computer has two folders for them.
      const saved = [
        { captureId: 'ambiguous-1', rawVersion: '25.0', sourceGeneration: 'photoshop-gen-25', message: 'Engine first ambiguity message' },
        { captureId: 'ambiguous-2', rawVersion: '24.0', sourceGeneration: 'photoshop-gen-24', message: 'Engine second ambiguity message' },
      ];
      const folders = [{ id: 'photoshop-2025', version: '26.0' }, { id: 'photoshop-beta', version: '27.0-beta' }];
      const evidence = { type: 'registry' };
      const savedFrom = (rawVersion: string) => ({ id: `saved-${rawVersion}`, detectorId: 'photoshop-install', rawVersion, normalizedVersion: rawVersion, evidence });

      /** The engine follows the pairs that the person chose. */
      const previewResolutions = (args: string[]) => [
        resolution({
          captureId: 'legacy-capture',
          configSetId: 'legacy',
          resolution: 'legacy_unverified',
          status: 'planned',
          label: 'Compatibility unknown',
          message: 'Engine legacy consent warning',
          remediation: 'Engine legacy remediation',
        }),
        ...saved.map(({ captureId, rawVersion, sourceGeneration, message }) => {
          const chosen = folders.find(({ id }) => args.includes(`${captureId}=${id}`));
          return resolution({
            captureId,
            sourceGeneration,
            sourceInstance: savedFrom(rawVersion),
            savedVersions: saved.map((one) => one.rawVersion),
            targetCandidates: folders.map(({ id, version }) => ({
              id, moduleId: 'apps.photoshop', detectorId: 'photoshop-install', rawVersion: version, normalizedVersion: version, evidence,
              targetGenerationFingerprint: `sha256:${id}`, restoreModuleRevision: 'revision-restore',
            })),
            folderChoices: folders.filter((folder) => folder !== chosen).map(({ id, version }) => ({ targetInstanceId: id, version, restoreTarget: `${captureId}=${id}` })),
            ...(chosen
              ? { resolution: 'direct', status: 'planned', targetInstanceId: chosen.id, folderVersion: chosen.version, label: 'Other version', message: 'Engine message for a chosen folder' }
              : { resolution: 'unknown', reason: 'ambiguous_target_instance', label: 'Choose a target', message }),
          });
        }),
      ];

      // The file that carries no version, and the two sets. The engine names a module and counts its files only for the first.
      const restoreEntries = [
        { type: 'copy', module: 'apps.photoshop', source: './configs/photoshop/older.json', target: 'C:\\test\\photoshop\\older.json' },
        ...['ambiguous-1', 'ambiguous-2'].map((captureId) => (
          { type: 'config-set', captureId, configSetId: 'preferences', module: 'apps.photoshop', source: `./configs/photoshop/${captureId}` }
        )),
      ];

      (window as any).__ENDSTATE_MOCK_ENGINE__ = (window as any).__E2E_MOCK_KIT__.engine({
        runEndstateOnce: async (_settings: unknown, command: string) => {
          const envelope = command === 'capabilities'
            ? {
                success: true,
                data: {
                  commands: {
                    apply: { flags: ['--restore-target'] },
                  },
                  features: { restoreFilter: { manifestEntries: '_manifest' } },
                },
              }
            : command === 'report'
              ? { success: true, data: { hasState: false } }
              : command === 'plan'
                ? {
                    success: true,
                    data: {
                      restoreEntries,
                    },
                  }
                : { success: true, data: {} };
          return {
            success: true,
            envelope,
            exitCode: 0,
            stdout: JSON.stringify(envelope),
            stderr: '',
          };
        },
        runEndstateStreaming: async (
          _settings: unknown,
          command: string,
          args: string[],
          _onEvent: Function,
          options?: { onNdjsonEvent?: (event: unknown) => void },
        ) => {
          if (command === 'capabilities') {
            return {
              exitCode: 0,
              envelope: {
                success: true,
                data: {
                  commands: {
                    apply: { flags: ['--restore-target'] },
                  },
                  features: { restoreFilter: { manifestEntries: '_manifest' } },
                },
              },
              stdout: '',
              stderr: '',
            };
          }
          if (command === 'report') {
            return {
              exitCode: 0,
              envelope: { success: true, data: { hasState: false } },
              stdout: '',
              stderr: '',
            };
          }
          if (command === 'apply') {
            const isPreview = args.includes('--dry-run');
            const failPreviewWithData = isPreview
              && Boolean((window as any).__CONFIG_GENERATION_PREVIEW_FAIL_WITH_DATA__);
            const failWithData = !isPreview
              && Boolean((window as any).__CONFIG_GENERATION_FAIL_WITH_DATA__);
            const commandFailed = failPreviewWithData || failWithData;
            if (!isPreview) {
              (window as any).__CONFIG_GENERATION_APPLY_ARGS__ = [...args];
              const events = [
                {
                  version: 1,
                  event: 'config-resolution',
                  runId: 'run-apply',
                  timestamp: '2026-07-16T00:00:00Z',
                  captureId: 'ambiguous-1',
                  moduleId: 'apps.photoshop',
                  configSetId: 'preferences',
                  targetCandidates: [],
                  resolution: 'migrate',
                  reason: null,
                  migrationPath: ['photoshop-gen-25', 'photoshop-gen-26'],
                  label: 'Engine migration selected',
                  message: 'Transient migration selected',
                  remediation: null,
                },
                {
                  version: 1,
                  event: 'config-migration',
                  runId: 'run-apply',
                  timestamp: '2026-07-16T00:00:01Z',
                  captureId: 'ambiguous-1',
                  configSetId: 'preferences',
                  stage: 'rollback',
                  status: 'completed',
                  reason: 'migration_validation_failed',
                  message: 'Transient rollback completed',
                  remediation: 'Transient retry advice',
                },
              ];
              for (const event of events) options?.onNdjsonEvent?.(event);
              await new Promise((resolve) => setTimeout(resolve, 1_000));
            }

            const finalResolutions = isPreview
              ? previewResolutions(args)
              : [
                  resolution({
                    captureId: 'legacy-capture',
                    configSetId: 'legacy',
                    resolution: 'legacy_unverified',
                    status: 'restored',
                    label: 'Legacy settings restored',
                    message: 'Engine final legacy result',
                  }),
                  resolution({
                    captureId: 'ambiguous-1',
                    sourceGeneration: 'photoshop-gen-25',
                    targetGeneration: 'photoshop-gen-26',
                    resolution: 'migrate',
                    migrationPath: ['photoshop-gen-25', 'photoshop-gen-26'],
                    status: failWithData ? 'rollback_failed' : 'rolled_back',
                    label: failWithData ? 'Migration rollback failed' : 'Migration rolled back',
                    message: failWithData
                      ? 'Engine final rollback failure result'
                      : 'Engine final rollback result',
                    remediation: failWithData
                      ? 'Engine final rollback failure remediation'
                      : 'Engine final rollback remediation',
                  }),
                  resolution({
                    captureId: 'ambiguous-2',
                    resolution: 'direct',
                    targetInstanceId: 'photoshop-beta',
                    status: 'restored',
                    label: 'Target restored directly',
                    message: 'Engine final direct result',
                  }),
                ];

            return {
              exitCode: commandFailed ? 1 : 0,
              envelope: {
                success: !commandFailed,
                error: failWithData
                  ? {
                      code: 'config_generation_migration_failed',
                      message: 'Engine terminal migration failure',
                      remediation: 'Engine terminal failure remediation',
                    }
                  : failPreviewWithData
                    ? {
                        code: 'config_generation_preview_failed',
                        message: 'Engine preview terminal failure',
                        remediation: 'Engine preview failure remediation',
                      }
                  : null,
                data: {
                  counts: {
                    installed: 1,
                    alreadyInstalled: 0,
                    failed: 0,
                    skippedFiltered: 0,
                  },
                  items: [],
                  actions: [{ id: 'photoshop', ref: 'Adobe.Photoshop', status: isPreview ? 'to_install' : 'installed' }],
                  restoreModulesAvailable: [{ id: 'apps.photoshop', displayName: 'Adobe Photoshop', entryCount: 1 }],
                  restoreEntries,
                  configModuleMap: { 'Adobe.Photoshop': 'apps.photoshop' },
                  warnings: commandFailed
                    ? [{ code: 'config_warning', message: 'Engine warning retained on failure' }]
                    : undefined,
                  restoreSummary: isPreview
                    ? undefined
                    : { total: 3, restored: 2, skipped: 0, failed: 1, backupLocation: null },
                  configResolutions: finalResolutions,
                  configResolutionSummary: {
                    total: 3,
                    direct: isPreview ? 0 : 1,
                    migrate: isPreview ? 0 : 1,
                    incompatible: 0,
                    unknown: isPreview ? 2 : 0,
                    legacyUnverified: 1,
                    selected: isPreview ? 0 : 3,
                    skipped: 0,
                    failed: isPreview ? 0 : 1,
                  },
                },
              },
              stdout: '',
              stderr: '',
            };
          }
          return {
            exitCode: 0,
            envelope: { success: true, data: {} },
            stdout: '',
            stderr: '',
          };
        },
      });
    });

    await page.goto(baseURL || '/');
    await page.waitForLoadState('networkidle');
  });

  test('requires legacy consent, forwards explicit targets, and trusts the final envelope', async ({ page }) => {
    await openSetupOf(page, 'generation-profile');

    await bringSettings(page);
    await openSetupPart(page, /ettings/);
    const legacyConsent = page.getByRole('checkbox', { name: 'Adobe Photoshop' });
    await expect(legacyConsent).toBeChecked();
    // The legacy settings fold into one quiet line, visible without opening
    // any disclosure; the engine's own warning sits behind the details.
    const folded = page.locator('[data-testid="config-resolution-folded"]');
    await expect(folded).toBeVisible();
    await expect(folded).toContainText('Compatibility not checked for 1 setting.');
    await expect(page.getByText('Engine legacy consent warning')).toHaveCount(0);
    await folded.getByRole('button', { name: 'Configuration details' }).click();
    await expect(folded.getByText('Engine legacy consent warning')).toBeVisible();

    // Each folder asks once which saved version goes into it, on the row of the app.
    for (const [folder, version] of [['26.0', '25.0'], ['27.0-beta', '24.0']]) {
      const field = page.getByRole('combobox', { name: `Adobe Photoshop: Which saved version goes to version ${folder} here?` });
      await expect(field).toHaveText('Choose a version');
      await field.click();
      await page.getByRole('option', { name: `Version ${version}`, exact: true }).click();
      await expect(field).toHaveText(`Version ${version}`);
    }
    // What the engine says of a row that the person can choose for stands nowhere else.
    await expect(page.getByText('Engine first ambiguity message')).toHaveCount(0);

    await page.keyboard.press('Escape');
    await installButton(page).click();
    await page.getByRole('button', { name: 'Show the steps' }).click();
    await expect(page.getByText('Transient rollback completed')).toBeVisible();
    await expect(setupResult(page)).toBeVisible({ timeout: 15_000 });
    // What did not come back stands in the row of its app alone, with the button that tries it again.
    const left = page.getByRole('region', { name: 'Left for you' }).getByRole('listitem');
    await expect(left).toHaveCount(1);
    await expect(left).toContainText('Some of its settings are not in. Endstate put back what was there before.');
    await expect(left.getByRole('button', { name: /^Try again/ })).toBeVisible();
    await openSetupPart(page, /ettings/);
    await expect(page.getByText('Engine final rollback result')).toHaveCount(0);
    await expect(page.getByText('Transient rollback completed')).not.toBeVisible();

    // The line above has the set that went back. Where it came from and went to stands with the details, behind one button.
    await expect(page.locator('[data-testid="config-resolution-group-migrate"]')).toHaveCount(0);
    await page.getByRole('dialog').getByRole('button', { name: 'Configuration details' }).click();
    await expect(page.locator('[data-testid="config-resolution-ambiguous-1"]').getByText('photoshop-gen-26', { exact: true })).toBeVisible();

    const applyArgs = await page.evaluate(() => (window as any).__CONFIG_GENERATION_APPLY_ARGS__);
    expect(applyArgs).toEqual([
      '--profile',
      'C:\\test\\profiles\\generation-profile.jsonc',
      '--expect-manifest-hash',
      'mock-hash',
      '--enable-restore',
      '--restore-target',
      'ambiguous-1=photoshop-2025',
      '--restore-target',
      'ambiguous-2=photoshop-beta',
      '--restore-filter',
      'apps.photoshop',
      '--only',
      'photoshop,apps.photoshop',
    ]);
  });

  test('does not enable restore or ask for targets while no settings are checked', async ({ page }) => {
    await openSetupOf(page, 'generation-profile');
    await bringSettings(page);
    await openSetupPart(page, /ettings/);

    await page.getByRole('checkbox', { name: 'Adobe Photoshop' }).click();
    // Settings that the run leaves out ask for no place.
    await expect(page.getByRole('combobox')).toHaveCount(0);

    await page.keyboard.press('Escape');
    await runSetup(page);

    const applyArgs = await page.evaluate(() => (window as any).__CONFIG_GENERATION_APPLY_ARGS__);
    expect(applyArgs).toEqual([
      '--profile',
      'C:\\test\\profiles\\generation-profile.jsonc',
      '--expect-manifest-hash',
      'mock-hash',
      '--only',
      'photoshop',
    ]);
  });

  test('keeps authoritative config outcomes when a failed envelope also has structured data', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).__CONFIG_GENERATION_FAIL_WITH_DATA__ = true;
    });
    await openSetupOf(page, 'generation-profile');

    await bringSettings(page);
    await openSetupPart(page, /ettings/);
    await expect(page.getByRole('checkbox', { name: 'Adobe Photoshop' })).toBeChecked();
    await page.keyboard.press('Escape');
    await installButton(page).click();

    await expect(page.getByText('Engine terminal migration failure')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Engine terminal failure remediation')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Left for you' }).getByRole('listitem')).toContainText('Some of its settings are not in. Endstate could not put back what was there before, so look at them in the app.');
    await expect(page.getByText('Engine warning retained on failure').first()).toBeVisible();
    await expect(page.getByText('Engine final rollback failure result')).toHaveCount(0);
  });

  test('keeps authoritative preview rows when a failed preview envelope has structured data', async ({ page }) => {
    await page.evaluate(() => {
      (window as any).__CONFIG_GENERATION_PREVIEW_FAIL_WITH_DATA__ = true;
    });
    await page.getByTestId('intent-setup').click();
    await page.getByRole('button', { name: /^generation-profile/ }).click();

    await expect(page.getByText('Engine preview terminal failure')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Engine preview failure remediation')).toBeVisible();
    await expect(page.locator('[data-testid="config-resolution-folded"]')).toHaveCount(0);

    await bringSettings(page);
    await openSetupPart(page, /ettings/);
    await expect(page.locator('[data-testid="config-resolution-folded"]')).toBeVisible();
    await expect(page.getByText('Engine warning retained on failure')).toBeVisible();
    await page.keyboard.press('Escape');
    // Only another look can say what a run would do.
    await expect(installButton(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled();
  });
});
