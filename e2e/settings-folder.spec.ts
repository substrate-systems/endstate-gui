import { expect, test, type Page } from '@playwright/test';
import type { EndstateCapabilitiesData } from '../src/types';
import type { ExtractSettingsData } from '../src/lib/settings-folder';
import { capabilitiesOf, type FakeSetup } from '../src/test/fake-setup-engine';
import { installStandInEngine } from './helpers/stand-in-engine';
import { installButton, openApp, openSetupOf, setupIsReady, setupResult } from './helpers/ui-mode';

/** What stays in the save: the list, the question before its files lose the password, and the folder. */

const STAYS = 'These settings have no place on Linux, so they stay in the save.';
const ONLY_WINDOWS = ['Example Launcher', 'Example Notes', 'Example Sound', 'Example Tuner', 'Example Window Tool'];
const idOf = (name: string) => `apps.${name.toLowerCase().replace(/ /g, '-')}`;

const SETUP: FakeSetup = {
  apps: [1, 2, 3].map((n) => ({ id: `example-${n}`, name: `Example App ${n}`, driver: 'nix', ref: `nixpkgs#example-${n}`, status: 'to_install', reason: 'missing' })),
  modules: [1, 2].map((n) => ({
    id: `apps.example-${n}`, name: `Example App ${n}`, owners: [`example-${n}`],
    entries: [{ type: 'copy', source: `./configs/example-${n}/a.json`, target: `/home/user/.config/example-${n}/a.json`, module: `apps.example-${n}` }],
  })),
  here: ['/home/user/.config/example-1/a.json'],
  names: Object.fromEntries(ONLY_WINDOWS.map((name) => [idOf(name), name])),
  staying: ONLY_WINDOWS.map((name) => ({ moduleId: idOf(name), path: `./configs/${idOf(name)}`, reason: 'no_place_on_this_system', message: STAYS })),
};

const FOUND: ExtractSettingsData = {
  folder: '/home/user/Settings from test-profile',
  programs: ONLY_WINDOWS.map((name, n) => ({
    moduleId: idOf(name), displayName: name, files: n + 1, values: n % 2, login: n === 1 ? 'login_found' : n < 3 ? 'can_hold_login' : 'nothing_known',
    reasons: [{ reason: 'no_place_on_this_system', message: STAYS }],
  })),
  restorable: [],
  notWritten: [{ moduleId: 'apps.example-keys', displayName: 'Example Keys', path: 'configs/keys/keys.xml', reason: 'can_hold_password', message: 'This file can hold a password, so Endstate does not write it.' }],
  warnings: [],
};

async function open(page: Page, { fails = false, hasCommand = true } = {}) {
  let isFailing = fails;
  const said = capabilitiesOf({ os: 'linux' });
  const calls = await installStandInEngine(page, () => ({
    setup: SETUP,
    capabilities: { ...said, commands: { ...said.commands, ...(hasCommand ? { 'extract-settings': { supported: true, flags: ['--from', '--out', '--also', '--all', '--dry-run', '--json'] } } : {}) } } as unknown as EndstateCapabilitiesData,
  }), {
    also: ({ command, args }) => {
      if (command !== 'extract-settings') return undefined;
      if (isFailing && !args.includes('--dry-run')) { isFailing = false; return {}; }
      return FOUND as unknown as Record<string, unknown>;
    },
  });
  await page.addInitScript(() => window.addEventListener('DOMContentLoaded', () => {
    const w = window as any;
    const invoke = w.__TAURI__.core.invoke;
    w.__opened = [];
    w.__TAURI__.core.invoke = async (command: string, args: any) => {
      if (command === 'free_settings_folder') return `/home/user/Settings from ${args.name}`;
      if (command === 'open_folder') { w.__opened.push(args.path); return null; }
      return invoke(command, args);
    };
  }));
  await openApp(page);
  await openSetupOf(page, 'test-profile');
  await setupIsReady(page);
  return calls;
}

/** The engine names one app more when the list asks it. */
const list = (page: Page) => page.getByRole('button', { name: /Settings of [56] apps stay in the save/ });
const put = (page: Page) => page.getByRole('button', { name: 'Put them in a folder' });
const question = (page: Page) => page.getByRole('dialog', { name: 'Put these settings in a folder?' });
const extracts = (calls: string[][]) => calls.filter(([command]) => command === 'extract-settings');

for (const colorScheme of ['dark', 'light'] as const) {
  for (const size of [{ width: 1152, height: 752 }, { width: 800, height: 600 }]) {
    test(`the settings that stay go into a folder after a yes, ${colorScheme}, ${size.width} by ${size.height}`, async ({ page }, info) => {
      test.setTimeout(90_000);
      const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}-${size.width}-${colorScheme}.png`), animations: 'disabled' });
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize(size);
      const calls = await open(page, { fails: true });

      await page.getByRole('switch', { name: /Bring back/ }).click();
      await setupIsReady(page);
      await expect(list(page)).toBeInViewport({ ratio: 1 });
      await shot('1-before-the-setup');
      await expect(page.getByText(/Example App 1 has settings here already/)).toBeVisible();
      expect(extracts(calls)).toHaveLength(0);

      await list(page).click();
      await expect(put(page)).not.toHaveAttribute('aria-busy', 'true');
      await expect(page.getByText('Example Keys')).toBeAttached();
      await shot('2-list');
      await put(page).click();
      await expect(question(page)).toBeInViewport({ ratio: 1 });
      await shot('3-question');
      expect(extracts(calls).every((args) => args.includes('--dry-run'))).toBe(true);

      await question(page).getByRole('button', { name: 'Put them in a folder' }).click();
      await expect(page.getByText('The folder could not be made')).toBeVisible();
      await shot('4-failed');
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByRole('button', { name: 'Open the folder' })).toBeVisible();
      await shot('5-folder');
      expect(await page.evaluate(() => (window as any).__opened)).toEqual([FOUND.folder]);

      await page.keyboard.press('Escape');
      await expect(list(page)).toBeFocused();
      await installButton(page).click();
      await expect(setupResult(page)).toBeVisible({ timeout: 20_000 });
      await shot('6-after-the-setup');
      await list(page).click();
      await expect(page.getByText('Example Window Tool')).toBeAttached();
      await shot('7-list-after');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /^See them: .*Settings came back/ }).click();
      await expect(page.getByText('What was here is replaced')).toBeVisible();
      await shot('8-replaced-after');
    });
  }
}

test('an engine without the command names the apps and has no button', async ({ page }) => {
  await open(page, { hasCommand: false });
  // Before the run they are in the list of the settings.
  await expect(list(page)).toHaveCount(0);
  await installButton(page).click();
  await expect(setupResult(page)).toBeVisible({ timeout: 20_000 });
  await list(page).click();
  await expect(page.getByText('Example Launcher')).toBeVisible();
  await expect(put(page)).toHaveCount(0);
});
