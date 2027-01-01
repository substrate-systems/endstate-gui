import { expect, test } from '@playwright/test';
import { installEngineMocks } from './helpers/mock-engine';
import { installButton, openApp, openSetupOf, openSetupPart, runSetup, setupCounts, setupIsReady } from './helpers/ui-mode';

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

    w.__ENDSTATE_MOCK_ENGINE__ = (window as any).__E2E_MOCK_KIT__.engine({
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
                { ...setting, ...(dryRun ? { status: 'planned' } : { status: 'skipped', reason: 'restore_disabled' }) },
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
    });
  });

  await openApp(page);
  await openSetupOf(page);
  const openApps = async (name: string) => {
    await page.getByRole('button', { name: new RegExp(`^${name}, `) }).click();
    return page.getByRole('dialog', { name });
  };
  // A dialog misses a key in its first milliseconds, before its library listens.
  const close = () => expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1000 });
  }).toPass();

  // Nothing can start before a choice, and no button promises it.
  await expect(setupCounts(page)).toContainText('2 need a replacement');
  await expect(setupCounts(page)).toContainText('2 to get yourself');
  await expect(installButton(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose 2 replacements' })).toBeEnabled();

  // A system package says what the system would change, once for all of them.
  let card = await openApps('Image Viewer');
  await expect(card.getByText('archive has the changes of all system packages here')).toBeVisible();
  await close();
  card = await openApps('Archive Tool');
  await expect(card.getByText('install common-library')).toBeVisible();
  await close();

  // The sound device of this computer.
  await expect(page.getByText('The settings of 1 app wait for a choice from you. “See the settings” has it')).toBeVisible();
  const settings = await openSetupPart(page, /ettings of /);
  const output = settings.getByRole('combobox', { name: 'Playback device for “Player”' });
  await expect(output).toContainText('Keep current output');
  await output.click();
  await page.getByRole('option', { name: 'hw:Interface,0' }).click();
  await expect(output).toContainText('hw:Interface,0');
  await expect(page.getByText('Choose a playback device on this computer.')).toHaveCount(0);
  await output.click();
  await page.getByRole('option', { name: 'Keep current output' }).click();
  await expect(output).toContainText('Keep current output');
  await close();

  // An app that comes only in part, and then asks for a yes to its licence. Without both, or after a no, nothing of it is in the run.
  card = await openApps('Media App');
  await card.getByRole('radio', { name: 'Media App' }).click();
  await expect(setupCounts(page)).toHaveCount(0);
  await close();
  await setupIsReady(page);
  await expect(setupCounts(page)).toContainText('1 licence to accept');
  await expect(installButton(page)).toHaveCount(0);
  card = await openApps('Media App');
  await card.getByRole('radio', { name: 'Accept the licence and install' }).click();
  await close();
  await expect(installButton(page)).toHaveText('Install 1 app');
  card = await openApps('Media App');
  await card.getByRole('radio', { name: 'Don’t install' }).click();
  await close();
  await expect(installButton(page)).toHaveCount(0);

  // Another app in its place.
  card = await openApps('Source Editor');
  await expect(card.getByText('Uses a different extension catalog')).toBeVisible();
  await card.getByRole('radio', { name: 'Alternate Editor' }).click();
  await close();
  await expect(installButton(page)).toHaveText('Install 1 app');
  await runSetup(page);
  await expect(page.getByRole('region', { name: 'Left for you' })).toBeVisible();
  // The settings were off for this run, so it says nothing of them.
  await expect(page.getByRole('button', { name: /^See .*ettings/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByText('Alternate Editor · Check failed')).toBeVisible();

  const question = page.getByRole('heading', { name: /^Undo the setup/ });
  await page.getByRole('button', { name: 'Undo this setup' }).click();
  await expect(question).toBeVisible();
  await expect(page.getByText('alternate-editor')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo this setup' }).click();
  await expect(question).toBeVisible();
  await page.getByRole('button', { name: 'Undo this setup' }).click();
  await expect(page.getByText('Back to how it was', { exact: true })).toBeVisible();
  const calls = await page.evaluate(() => (window as any).__choiceCalls);
  expect(calls.choicesArgs.at(-1)).toContain('/private/choices.json');
  expect(calls.rollbackArgs).toEqual([
    ['--run-id', 'setup-example', '--enable-restore', '--dry-run'],
    ['--run-id', 'setup-example', '--enable-restore', '--dry-run'],
    ['--run-id', 'setup-example', '--enable-restore', '--confirm'],
  ]);
});
