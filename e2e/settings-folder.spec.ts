import { expect, test, type Page, type TestInfo } from '@playwright/test';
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
  staying: ONLY_WINDOWS.map((name) => ({ moduleId: idOf(name), displayName: name, path: `./configs/${idOf(name)}`, reason: 'no_place_on_this_system', message: STAYS })),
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

interface Says { hasCommand?: boolean; /** The answers of the command in their order, the last one for each later call. `null`: it gives no answer. */ answers?: Array<object | null>; /** A call waits until this ends. */ wait?: () => Promise<void>; cannotOpen?: boolean }

async function open(page: Page, { hasCommand = true, answers = [{}], wait, cannotOpen = false }: Says = {}) {
  let asked = 0;
  const said = capabilitiesOf({ os: 'linux' });
  const calls = await installStandInEngine(page, () => ({
    setup: SETUP,
    capabilities: { ...said, commands: { ...said.commands, ...(hasCommand ? { 'extract-settings': { supported: true, flags: ['--from', '--out', '--also', '--all', '--dry-run', '--json'] } } : {}) } } as unknown as EndstateCapabilitiesData,
  }), {
    also: async ({ command }) => {
      if (command !== 'extract-settings') return undefined;
      const answer = answers[Math.min(asked++, answers.length - 1)];
      await wait?.();
      return answer ? { ...FOUND, ...answer } as unknown as Record<string, unknown> : {};
    },
  });
  await page.addInitScript((isStuck) => window.addEventListener('DOMContentLoaded', () => {
    const w = window as any;
    const invoke = w.__TAURI__.core.invoke;
    w.__opened = [];
    w.__TAURI__.core.invoke = async (command: string, args: any) => {
      if (command === 'free_settings_folder') return `/home/user/Settings from ${args.name}`;
      if (command === 'open_folder') { if (isStuck) throw new Error('No program opens it.'); w.__opened.push(args.path); return null; }
      return invoke(command, args);
    };
  }), cannotOpen);
  await openApp(page);
  await openSetupOf(page, 'test-profile');
  await setupIsReady(page);
  return calls;
}

const before = (page: Page) => page.getByRole('button', { name: /Settings of 6 apps stay in the save$/ });
const after = (page: Page) => page.getByRole('button', { name: /Keep this save: settings of 6 apps stay in it$/ });
const unknown = (page: Page) => page.getByRole('button', { name: /Some settings stay in the save$/ });
const put = (page: Page) => page.getByRole('button', { name: 'Put them in a folder' });
const question = (page: Page) => page.getByRole('dialog', { name: 'Put these settings in a folder?' });
const extracts = (calls: string[][]) => calls.filter(([command]) => command === 'extract-settings');

for (const colorScheme of ['dark', 'light'] as const) {
  for (const size of [{ width: 1152, height: 752 }, { width: 800, height: 600 }]) {
    test.describe(`${colorScheme}, ${size.width} by ${size.height}`, () => {
      test.use({ colorScheme, viewport: size });
      const take = (page: Page, info: TestInfo) => (name: string) => page.screenshot({ path: info.outputPath(`${name}-${size.width}-${colorScheme}.png`), animations: 'disabled' });

      test('the settings that stay go into a folder after a yes', async ({ page }, info) => {
        test.setTimeout(90_000);
        const shot = take(page, info);
        // The look before the setup answers, and the first write does not.
        const calls = await open(page, { answers: [{}, null, {}] });
        await expect(before(page)).toBeInViewport({ ratio: 1 });
        await shot('01-before-the-setup');
        await before(page).click();
        await expect(page.getByText('Example Keys')).toBeAttached();
        await shot('02-list');
        await put(page).click();
        await expect(question(page)).toBeInViewport({ ratio: 1 });
        await shot('03-question');
        expect(extracts(calls).every((args) => args.includes('--dry-run'))).toBe(true);

        await question(page).getByRole('button', { name: 'Put them in a folder' }).click();
        await expect(page.getByText('The folder could not be made')).toBeVisible();
        await shot('04-failed');
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(page.getByRole('button', { name: 'Open the folder' })).toBeVisible();
        await shot('05-folder');
        expect(await page.evaluate(() => (window as any).__opened)).toEqual([FOUND.folder]);

        await page.keyboard.press('Escape');
        await expect(before(page)).toBeFocused();
        await installButton(page).click();
        await expect(setupResult(page)).toBeVisible({ timeout: 20_000 });
        await expect(after(page)).toBeVisible();
        // The settings were off for this run.
        await expect(page.getByText(/The settings stayed off/)).toBeVisible();
        await after(page).scrollIntoViewIfNeeded();
        await shot('06-after-the-setup');
        await after(page).click();
        await expect(page.getByText('Example Window Tool')).toBeAttached();
        await shot('07-list-after');
      });

      test('it has no number while Endstate looks, and says when it works', async ({ page }, info) => {
        const shot = take(page, info);
        let goOn = () => {};
        const hold = () => new Promise<void>((done) => { goOn = done; });
        await open(page, { wait: hold });
        await expect(unknown(page)).toBeInViewport({ ratio: 1 });
        await shot('08-no-number');
        await unknown(page).click();
        await expect(page.getByText('Looking at these settings')).toBeVisible();
        await shot('09-looking');
        goOn();
        await put(page).click();
        await question(page).getByRole('button', { name: 'Put them in a folder' }).click();
        await expect(page.getByText('Putting them in a folder')).toBeVisible();
        await shot('10-working');
        goOn();
        await expect(page.getByRole('button', { name: 'Open the folder' })).toBeVisible();
      });

      test('it says when it could not look, and when it could not check the computer', async ({ page }, info) => {
        const shot = take(page, info);
        await open(page, { answers: [null, { warnings: [{ code: 'computer_not_checked', message: 'The programs are not known.' }] }, {}] });
        await unknown(page).click();
        await expect(page.getByText('Endstate could not look at these settings')).toBeVisible();
        await shot('11-could-not-look');
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(page.getByText('Endstate could not check which apps are on this computer')).toBeVisible();
        await shot('12-not-checked');
        await page.getByRole('button', { name: 'Check again' }).click();
        await expect(page.getByText('Endstate could not check which apps are on this computer')).toHaveCount(0);
      });

      test('the line says it when nobody knows whether settings stay', async ({ page }, info) => {
        const shot = take(page, info);
        await open(page, { answers: [{ folder: '', programs: [], notWritten: [], warnings: [{ code: 'computer_not_checked', message: 'The programs are not known.' }] }] });
        const line = page.getByRole('button', { name: /Endstate could not check whether settings stay in the save$/ });
        await expect(line).toBeVisible();
        await shot('16-nobody-knows');
        await line.click();
        await expect(page.getByText('Settings can stay in the save')).toBeVisible();
        await shot('17-nobody-knows-list');
      });

      test('it says when the folder does not open, and when nothing can go into one', async ({ page }, info) => {
        const shot = take(page, info);
        await open(page, { cannotOpen: true, answers: [{}, {}, { folder: '', programs: [] }] });
        await before(page).click();
        await put(page).click();
        await question(page).getByRole('button', { name: 'Put them in a folder' }).click();
        await expect(page.getByText(/The folder could not be opened/)).toBeVisible();
        await shot('13-could-not-open');
        await page.keyboard.press('Escape');
        await installButton(page).click();
        await expect(setupResult(page)).toBeVisible({ timeout: 20_000 });
        await page.getByRole('button', { name: /Keep this save: settings of 1 app stay in it$/ }).click();
        await expect(page.getByText('Endstate can put none of this in a folder')).toBeVisible();
        await shot('14-nothing-to-write');
      });

      test('the question before a save is deleted says that it can be the only copy', async ({ page }, info) => {
        const shot = take(page, info);
        const said = capabilitiesOf({ os: 'linux' });
        await installStandInEngine(page, () => ({ setup: SETUP, capabilities: { ...said, features: { ...said.features, profileArchives: true } } as EndstateCapabilitiesData }), { also: async ({ command }) => (command === 'profile' ? { valid: true, errors: [] } : undefined) });
        // A save, and not a plain list of apps.
        await page.addInitScript(() => { (window as any).__test_profileFiles = new Set(['C:\\test\\profiles\\old-desk.endstate']); });
        await openApp(page);
        await page.getByTestId('intent-setup').click();
        await page.getByRole('button', { name: /^About old-desk/ }).click();
        await page.getByRole('button', { name: 'Delete it' }).click();
        await expect(page.getByRole('dialog', { name: /^Delete old-desk.*\?$/ })).toContainText('This save can be the only copy of settings that are not on this computer.');
        await shot('15-delete');
      });
    });
  }
}

test('an engine without the command names the apps and has no button', async ({ page }) => {
  await open(page, { hasCommand: false });
  // Before the run they are in the list of the settings.
  await expect(page.getByRole('button', { name: /in the save$/ })).toHaveCount(0);
  await installButton(page).click();
  await expect(setupResult(page)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /Keep this save: some settings stay in it$/ }).click();
  await expect(page.getByText('Example Launcher')).toBeVisible();
  await expect(put(page)).toHaveCount(0);
});
