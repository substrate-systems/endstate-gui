import { expect, test, type Page } from '@playwright/test';
import { installEngineMocks } from './helpers/mock-engine';
import { openApp, previewTestProfile } from './helpers/ui-mode';

test('reviews a saved destination choice and confirms undo against the same run', async ({ page }) => {
  await installEngineMocks(page, { settings: { engineMode: 'bundled', dryRunEnabled: false } });
  await page.route(/https?:\/\/(?!127\.0\.0\.1(?::|\/))/, route => route.abort());
  await page.addInitScript(() => {
    const w = window as any;
    const sourceId = 'winget:Example.Editor';
    const nonFreeId = 'winget:Example.Media';
    const choicePath = '/private/choices.json';
    const suggestions = [{ id: 'alternate-editor', name: 'Alternate Editor', note: 'Uses a different extension catalog' }];
    const setting = { appId: 'editor', moduleId: 'apps.editor', id: 'text-size', class: 'exact' };
    type TestChoice = { playbackDevice?: string; alternative?: string; allowLossy?: true; allowUnfree?: true };
    const saved = new Map<string, Record<string, TestChoice>>();
    const choicesArgs: string[][] = [];
    const rollbackArgs: string[][] = [];
    let activeChoices: Record<string, TestChoice> = {};
    w.__choiceCalls = { choicesArgs, rollbackArgs };
    window.addEventListener('DOMContentLoaded', () => {
      const originalInvoke = w.__TAURI__.core.invoke;
      w.__TAURI__.core.invoke = (command: string, args: { profileKey: string; apps?: Record<string, TestChoice> }) => {
        if (command !== 'setup_destination_choices') return originalInvoke(command, args);
        if (args.apps) saved.set(args.profileKey, args.apps);
        const apps = saved.get(args.profileKey) ?? {};
        activeChoices = apps;
        return { apps, path: Object.keys(apps).length ? choicePath : null };
      };
    });

    w.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateOnce: async (_settings: unknown, command: string, args: string[]) => {
        if (command === 'capabilities') {
          return {
            success: true,
            envelope: {
              success: true,
              data: { platform: { os: 'linux', drivers: ['nix'] }, commands: { apply: { supported: true, flags: ['--only', '--choices'] }, verify: { supported: true, flags: ['--choices'] } } },
            },
          };
        }
        if (command === 'verify') {
          return {
            success: true,
            envelope: {
              success: true,
              data: {
                summary: { total: 1, pass: 0, fail: 1 },
                results: [{ type: 'app', id: 'editor', name: 'Alternate Editor', status: 'fail' }],
              },
            },
          };
        }
        if (command === 'rollback') {
          rollbackArgs.push(args);
          const dryRun = args.includes('--dry-run');
          return {
            success: true,
            envelope: {
              success: true,
              data: { dryRun, removedRefs: ['alternate-editor'], settings: [{ ...setting, status: dryRun ? 'planned' : 'reverted' }] },
            },
          };
        }
        return { success: true, envelope: { success: true, data: {} } };
      },
      runEndstateStreaming: async (_settings: unknown, _command: string, args: string[]) => {
        choicesArgs.push(args);
        const choices = args.includes(choicePath) ? activeChoices : {};
        const choice = choices[sourceId];
        const nonFree = choices[nonFreeId];
        const dryRun = args.includes('--dry-run');
        const mapping = choice
          ? { sourceId, class: 'lossy', alternative: choice.alternative, suggestions }
          : { sourceId, class: 'unsupported', reason: 'unsupported_on_linux', suggestions };
        const actions = [
          { id: 'player', name: 'Player', status: 'present' },
          { id: 'editor', name: choice ? 'Alternate Editor' : 'Source Editor', status: choice ? dryRun ? 'to_install' : 'installed' : 'skipped', mapping },
          {
            id: 'archive', name: 'Archive Tool', status: 'skipped',
            mapping: {
              class: 'exact', reason: 'native_preview_required',
              native: { ref: 'archive', package: 'archive', simulationGroup: 'archive', simulation: 'complete',
                effects: [{ action: 'install', packageId: 'common-library' }] },
            },
          },
          {
            id: 'viewer', name: 'Image Viewer', status: 'skipped',
            mapping: {
              class: 'exact', reason: 'native_preview_required',
              native: { ref: 'viewer', package: 'viewer', simulationGroup: 'archive', simulation: 'complete' },
            },
          },
          {
            id: 'media', name: 'Media App', status: nonFree?.allowLossy && nonFree.allowUnfree ? 'to_install' : 'skipped',
            mapping: {
              sourceId: nonFreeId, class: 'lossy', requiresUnfree: true,
              ...(nonFree?.allowLossy
                ? nonFree.allowUnfree ? {} : { reason: 'unfree_consent_required' }
                : { reason: 'consent_required' }),
            },
          },
        ];
        return {
          exitCode: 0,
          stdout: '',
          stderr: '',
          envelope: {
            success: true,
            data: {
              dryRun,
              actions,
              outcome: 'partial',
              stateRunId: dryRun ? undefined : 'setup-example',
              settings: [
                { ...setting, status: 'skipped', reason: 'restore_disabled' },
                {
                  appId: 'player', moduleId: 'apps.player', id: 'output', class: 'exact',
                  sourceId: 'linux:flatpak:org.example.Player', playbackDevices: ['hw:Interface,0'],
                  ...(choices['linux:flatpak:org.example.Player']?.playbackDevice
                    ? { status: 'planned' }
                    : { status: 'skipped', reason: 'choose_playback_device' }),
                },
              ],
            },
          },
        };
      },
    };
  });

  await openApp(page);
  await previewTestProfile(page);
  await expect(page.getByText('This app is unavailable on Linux.')).toBeVisible();
  await expect(page.getByText('4 skipped')).toBeVisible();
  await page.getByText('System package · viewer').click();
  await expect(page.getByText('See “archive” for the combined preview.')).toBeVisible();
  await page.getByText('System package · archive').click();
  await expect(page.getByText('install · common-library')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apply changes' })).toHaveCount(0);
  const output = page.getByRole('combobox', { name: 'Playback device for Player' });
  await expect(output).toContainText('Keep current output');
  await output.click();
  await page.getByRole('option', { name: 'hw:Interface,0' }).click();
  await expect(output).toContainText('hw:Interface,0');
  await expect(page.getByText('Choose a playback device on this computer.')).toHaveCount(0);
  await output.click();
  await page.getByRole('option', { name: 'Keep current output' }).click();
  await expect(output).toContainText('Keep current output');
  const nonFree = page.getByRole('checkbox', { name: 'Allow non-free software' });
  const media = page.getByRole('combobox', { name: 'Destination choice for Media App' });
  await expect(nonFree).not.toBeChecked();
  await media.click();
  await page.getByRole('option', { name: 'Allow this match with differences' }).click();
  await expect(page.getByText('This package needs approval for non-free software.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apply changes' })).toHaveCount(0);
  await nonFree.check();
  await expect(page.getByRole('button', { name: 'Apply changes' })).toBeVisible();
  await nonFree.uncheck();
  await expect(page.getByRole('button', { name: 'Apply changes' })).toHaveCount(0);
  await media.click();
  await page.getByRole('option', { name: 'Use default match' }).click();
  await expect(media).toContainText('Use default match');
  const choice = page.getByRole('combobox', { name: /^Destination choice for (Source|Alternate) Editor$/ });
  await choice.click();
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  expect(nodes.some(node => node.role?.value === 'option' && node.name?.value.includes('Alternate Editor'))).toBe(true);
  await cdp.detach();
  await page.getByRole('option', { name: /Alternate Editor/ }).click();
  await expect(choice).toContainText('Alternate Editor');
  await choice.click();
  await page.getByRole('option', { name: 'Use default match' }).click();
  await expect(choice).toContainText('Use default match');
  await expect(page.getByRole('button', { name: 'Apply changes' })).toHaveCount(0);
  await choice.click();
  await page.getByRole('option', { name: /Alternate Editor/ }).click();
  await page.getByRole('button', { name: 'Apply changes' }).click();
  await expect(page.getByText('Setup partially completed')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Settings outcomes' })).toContainText('text-size');

  await page.getByRole('button', { name: 'Verify setup' }).click();
  await expect(page.getByText('Verification found issues')).toBeVisible();
  await expect(page.getByText('Alternate Editor · Check failed')).toBeVisible();
  await page.getByRole('button', { name: 'Preview undo' }).click();
  await expect(page.getByText('To remove · alternate-editor')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Confirm undo' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Preview undo' }).click();
  await page.getByRole('button', { name: 'Confirm undo' }).click();
  await expect(page.getByText('Undo finished', { exact: true })).toBeVisible();
  const calls = await page.evaluate(() => (window as any).__choiceCalls);
  expect(calls.choicesArgs.at(-1)).toContain('/private/choices.json');
  expect(calls.rollbackArgs).toEqual([
    ['--run-id', 'setup-example', '--enable-restore', '--dry-run'],
    ['--run-id', 'setup-example', '--enable-restore', '--dry-run'],
    ['--run-id', 'setup-example', '--enable-restore', '--confirm'],
  ]);
});

async function scanAppsOnlyTransfer(page: Page) {
  const baseline = 'C:\\profiles\\full.endstate';
  await installEngineMocks(page, { settings: { scheduleManifestPath: baseline } });
  await page.addInitScript(() => {
    const w = window as any;
    w.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateOnce: async (_settings: unknown, command: string) => ({
        success: true,
        envelope: {
          success: true,
          data: command === 'capabilities' ? {
            commands: { capture: { supported: true, flags: ['--portable'] } },
            features: { schedule: { bundleManifestSupported: true } },
          } : {},
        },
      }),
      runEndstateStreaming: async (_settings: unknown, command: string, args: string[]) => {
        if (command !== 'capture') return w.__E2E_MOCK_KIT__.startup(command);
        if (!args.includes('--portable')) throw new Error('Expected a portable capture');
        return w.__E2E_MOCK_KIT__.result({
          outputPath: 'C:\\cache\\transfer.endstate', outputFormat: 'zip',
          appsIncluded: [{ id: 'editor', name: 'Editor' }],
        });
      },
    };
  });

  await openApp(page);
  await page.getByTestId('intent-save').click();
  await page.getByRole('checkbox', { name: /move to another operating system/i }).check();
  await page.getByTestId('save-flow-start-scan').click();
  await expect(page.getByText('Scan complete')).toBeVisible();
  await expect(page.getByText(/no portable preferences captured/i)).toBeVisible();
  return baseline;
}

test('an unreadable transfer cannot fall back to a download without its settings', async ({ page }) => {
  await scanAppsOnlyTransfer(page);
  await page.evaluate(() => {
    const core = (window as any).__TAURI__.core;
    const invoke = core.invoke;
    core.invoke = (command: string, args: unknown) => {
      if (command === 'read_file_base64') throw new Error('Read failed');
      return invoke(command, args);
    };
  });
  const downloads: string[] = [];
  page.on('download', file => downloads.push(file.suggestedFilename()));
  await page.getByTestId('save-flow-save-file').click();
  await expect(page.getByText(/could not read the transfer file/i)).toBeVisible();
  expect(downloads).toEqual([]);
});

test('saving an apps-only transfer keeps the full scheduled backup', async ({ page }) => {
  const baseline = await scanAppsOnlyTransfer(page);
  // Supply the native Save dialog after the browser engine has finished scanning.
  await page.evaluate(() => {
    const w = window as any;
    const paths = ['C:\\profiles\\FULL.endstate', 'C:\\profiles\\transfer.endstate'];
    w.__TAURI_INTERNALS__ = { invoke: async () => paths.shift() };
    w.__copies = [];
    const invoke = w.__TAURI__.core.invoke;
    w.__TAURI__.core.invoke = (command: string, args: { destPath: string }) => {
      if (command === 'copy_file') return w.__copies.push(args.destPath);
      return invoke(command, args);
    };
  });
  await page.getByTestId('save-flow-save-file').click();
  await expect(page.getByText(/choose another file/i)).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Transfer saved')).toBeVisible();
  await expect(page.getByText(/no portable preferences/i)).toBeVisible();
  expect(await page.evaluate(() => (window as any).__copies)).toEqual(['C:\\profiles\\transfer.endstate']);
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('test:endstate-gui-settings')!));
  expect(settings.scheduleManifestPath).toBe(baseline);
});
