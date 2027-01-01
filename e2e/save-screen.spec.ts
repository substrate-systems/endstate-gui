import { expect, test, type Page } from '@playwright/test';
import type { EndstateCapabilitiesData } from '../src/types';
import { capabilitiesOf, listOf } from '../src/test/fake-setup-engine';
import { PROGRAMS, type Computer } from '../src/test/save-engine/stand-in';
import { installStandInEngine } from './helpers/stand-in-engine';
import { openApp, openSaveScreen, saveButton, saveCapture } from './helpers/ui-mode';

/** What only a browser proves about Save: sizes, the keyboard, and which file is written where. */

const BASELINE = 'C:\\profiles\\full.endstate';

const NOTHING_THERE: Computer['settings'] = Object.fromEntries(Object.keys(PROGRAMS).map((id) => [id, 'none']));
const appsFrom = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => first + i);

/** On Windows each app has its entry in the list of installed programs, and the last one is from Chocolatey, so that every list has something. */
function windowsWith(apps: ReadonlyArray<readonly [ref: string, name: string]>, more: Partial<Computer> = {}): Computer {
  const last = apps[apps.length - 1];
  return {
    system: 'windows', settings: NOTHING_THERE,
    winget: apps.slice(0, -1).map(([ref, name]) => [ref, name, `${ref}_is1`]), choco: [last],
    list: [...apps.slice(0, -1).map(([ref, name]) => [`${ref}_is1`, name] as const), [last[0], last[1]]], ...more,
  };
}
const numbered = (count: number) => appsFrom(1, count).map((n) => [`Example.App${n}`, `Example App ${n}`] as const);
const LINUX = (count: number): Computer => ({ system: 'linux', settings: NOTHING_THERE, flatpak: appsFrom(1, count).map((n) => [`org.example.App${n}`, `Example App ${n}`]) });
/** Apps whose settings are there, and cannot be read. */
const LOCKED = [['Example.Suite', 'Example Suite'], ['Example.Editor', 'Example Editor'], ['Example.Notes', 'Example Notes'], ['Example.Paint', 'Example Paint'], ['Example.Tool', 'Example Tool']] as const;
const lockedWith = (count: number) => windowsWith([...LOCKED, ...numbered(count - LOCKED.length)], { settings: Object.fromEntries(Object.keys(PROGRAMS).map((id) => [id, 'unreadable'])) });
/** Two apps have the same settings, and Chocolatey cannot be read. */
const SHARED = windowsWith([['Example.Suite', 'Example Suite'], ['Example.Calendar', 'Example Calendar'], ...numbered(1), ['example-tool', 'Example Tool']], { settings: { ...NOTHING_THERE, 'example-suite': 'there' }, fails: ['chocolatey'] });

/** Save with the stand-in engine. `native`: the app has a native side, which writes the file. */
async function openSave(page: Page, first: Computer = LINUX(3), { native = false, checksOn = false } = {}) {
  let computer = first;
  const said = capabilitiesOf();
  const capabilities = { ...said, features: { ...said.features, schedule: { bundleManifestSupported: true } } } as EndstateCapabilitiesData;
  const calls = await installStandInEngine(page, () => ({ computer, capabilities }), { settings: { scheduleEnabled: checksOn, scheduleManifestPath: BASELINE } });
  const walk = { change: (next: Computer) => { computer = next; }, captures: () => calls.filter(([command]) => command === 'capture') };
  await openApp(page);
  await openSaveScreen(page);
  if (!native) return walk;
  // The native side, given to the page after its engine has answered.
  await page.evaluate(() => {
    const w = window as any;
    w.__dialog = [];
    w.__copies = [];
    w.__TAURI_INTERNALS__ = { invoke: async () => w.__dialog.shift() ?? null };
    const invoke = w.__TAURI__.core.invoke;
    w.__TAURI__.core.invoke = (command: string, args: { sourcePath: string; destPath: string; path: string }) => {
      if (command === 'copy_file') { w.__copies.push([args.sourcePath, args.destPath]); return Promise.resolve(null); }
      if (command === 'check_file_exists') return Promise.resolve(args.path.endsWith('laptop.endstate'));
      return invoke(command, args);
    };
  });
  // The next render of the app reads that it has a native side.
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog')).toBeVisible();
  // A dialog misses a key in its first milliseconds, before its library listens.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await page.getByRole('button', { name: 'List' }).click();
  await page.getByRole('textbox', { name: 'Name of the file' }).fill('desk');
  await expect(page.getByRole('button', { name: 'to This computer' })).toBeVisible();
  return walk;
}

const leaveOut = (page: Page, name: string) => page.getByRole('checkbox', { name: `Save ${name}`, exact: true }).click();
const copies = (page: Page) => page.evaluate(() => (window as any).__copies);

for (const size of [{ width: 800, height: 600 }, { width: 1152, height: 752 }]) {
  for (const apps of [1, 108, 420]) {
    test(`shows the heading, the apps and Save together with ${apps} at ${size.width} by ${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      await openSave(page, LINUX(apps));
      for (const view of ['Icons', 'List']) {
        await page.getByRole('button', { name: view, exact: true }).click();
        await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
        await expect(saveButton(page)).toBeInViewport({ ratio: 1 });
        await expect(page.locator('[data-app]').first()).toBeInViewport({ ratio: 1 });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}

test('the keyboard alone reaches every app, the button for more, and a card and back', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSave(page, LINUX(420));
  await page.getByRole('searchbox', { name: 'Find an app' }).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await expect(page.locator('[data-app]').first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-app]').nth(1)).toBeFocused();
  await page.keyboard.press('Tab');
  const more = page.getByRole('button', { name: 'More below' });
  await expect(more).toBeFocused();
  for (let i = 0; i < 40 && await more.count(); i++) await page.keyboard.press('Enter');
  await expect(more).toHaveCount(0);
  await expect(page.locator('[data-app]:focus')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-app]:focus')).toBeVisible();
});

test('a search moves to the app that it finds', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await openSave(page, LINUX(420));
  const last = page.locator('[data-app]').last();
  await expect(last).not.toBeInViewport();
  await page.getByRole('searchbox', { name: 'Find an app' }).fill((await last.getAttribute('aria-label'))!.split(',')[0]);
  await expect(last).toBeInViewport({ ratio: 1 });
});

test('a save without an app comes from its own capture', async ({ page }) => {
  const walk = await openSave(page, windowsWith(numbered(3)), { native: true });
  await leaveOut(page, 'Example App 2');
  await saveCapture(page);
  await expect(page.getByTestId('save-receipt-contents')).toHaveText('2 apps');
  await page.getByRole('button', { name: 'Full list' }).click();
  await expect(page.getByText('You left out 1')).toBeVisible();
  expect(walk.captures()).toHaveLength(2);
  expect(listOf(walk.captures()[1], '--exclude')).toEqual(['winget:Example.App2']);
  expect(await copies(page)).toEqual([['C:\\cache\\capture-2.endstate', expect.stringMatching(/desk\.endstate$/)]]);
});

for (const size of [{ width: 800, height: 600 }, { width: 1152, height: 752 }]) {
  test(`the buttons of the receipt cover nothing that has the focus at ${size.width} by ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openSave(page, lockedWith(30), { native: true });
    await leaveOut(page, 'Example App 2');
    // Settings without an app are missing too, and no row says that.
    await saveCapture(page, 'Saved, but not everything');
    await expect(page.getByTestId('save-receipt-name')).toBeVisible();
    const last = page.getByRole('button', { name: 'Done' });
    await page.getByRole('heading', { level: 1 }).focus();
    for (let i = 0; i < 20 && !await last.evaluate((element) => element === document.activeElement); i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => {
        const { left, top, width, height } = document.activeElement!.getBoundingClientRect();
        return document.activeElement!.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      })).toBe(true);
    }
    await expect(last).toBeFocused();
  });
}

for (const size of [{ width: 800, height: 600 }, { width: 1152, height: 752 }]) {
  test(`a login that the engine found is in sight on the receipt at ${size.width} by ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openSave(page, windowsWith([...LOCKED, ...numbered(25)], { settings: { ...NOTHING_THERE, 'example-suite': 'there' }, logins: ['example-suite'] }), { native: true });
    await saveCapture(page);
    const says = page.getByRole('region', { name: 'A login is in this file' }).getByText('A web address with a login in it');
    await expect(says).toBeInViewport({ ratio: 1 });
    // Nothing lies over it either, such as the buttons.
    expect(await says.evaluate((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return [top + 4, top + height - 4].every((y) => element.contains(document.elementFromPoint(left + width / 2, y)));
    })).toBe(true);
  });
}

for (const size of [{ width: 800, height: 600 }, { width: 1152, height: 752 }]) {
  test(`shared settings have one switch, and a loss stays in sight at ${size.width} by ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    const walk = await openSave(page, SHARED);
    const tile = (name: string) => page.locator(`[data-app][aria-label^="${name}"]`);
    const settings = page.getByRole('dialog').getByRole('switch', { name: /settings/i });
    await tile('Example Suite').click();
    await expect(page.getByRole('dialog')).toContainText('Shared with Example Calendar: the switch counts for both');
    await settings.click();
    await page.keyboard.press('Escape');
    await tile('Example Calendar').click();
    await expect(settings).not.toBeChecked();
    await page.keyboard.press('Escape');

    walk.change({ ...SHARED, winget: SHARED.winget!.filter(([ref]) => ref !== 'Example.App1'), list: SHARED.list!.filter(([, name]) => name !== 'Example App 1') });
    await page.getByRole('button', { name: 'Look again' }).click();
    await expect(page.getByText('Endstate found Example App 1 before, and does not find it now')).toBeInViewport({ ratio: 1 });
    await expect(saveButton(page)).toBeInViewport({ ratio: 1 });
    await tile('Example Suite').click();
    await expect(settings).not.toBeChecked();
  });
}

test('a name that is taken is never written over without a word', async ({ page }) => {
  await openSave(page, windowsWith(numbered(3)), { native: true });
  await page.getByRole('textbox', { name: 'Name of the file' }).fill('laptop');
  await saveButton(page).click();
  await expect(page.getByRole('dialog', { name: 'laptop is already there' })).toBeVisible();
  expect(await copies(page)).toEqual([]);
  // The keyboard goes on from here, with the answer that writes over nothing.
  await expect(page.getByRole('button', { name: 'Keep both' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('save-receipt-name')).toHaveText('laptop-2.endstate');
});

test('the receipt names the folder that the copy went to', async ({ page }) => {
  await openSave(page, windowsWith(numbered(3)), { native: true });
  await page.getByRole('button', { name: 'to This computer' }).click();
  await page.getByRole('button', { name: /^Another folder/ }).click();
  await page.evaluate(() => { (window as any).__dialog = ['E:\\Stick\\Old laptop\\desk.endstate']; });
  await saveCapture(page);
  await expect(page.getByText('In E: › Stick › Old laptop', { exact: true })).toBeVisible();
  await expect(page.getByText(/Copy it off/)).toHaveCount(0);
});

test('a save with something left out keeps the full scheduled backup', async ({ page }) => {
  await openSave(page, windowsWith(numbered(3)), { native: true, checksOn: true });
  await leaveOut(page, 'Example App 1');
  await page.getByRole('button', { name: 'to This computer' }).click();
  await page.getByRole('button', { name: /^Another folder/ }).click();
  await page.evaluate(() => { (window as any).__dialog = ['C:\\profiles\\FULL.endstate', 'C:\\profiles\\some.endstate']; });
  await saveButton(page).click();
  await expect(page.getByRole('alert')).toContainText('Choose another name for this save', { timeout: 20_000 });
  expect(await copies(page)).toEqual([]);
  // The same name would be refused again, so there is no second try with it.
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Choose another name' }).click();
  await expect(page.getByTestId('save-receipt-name')).toHaveText('some.endstate', { timeout: 20_000 });
  expect((await copies(page)).map((copy: string[]) => copy[1])).toEqual(['C:\\profiles\\some.endstate']);
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('test:endstate-gui-settings')!));
  expect(settings.scheduleManifestPath).toBe(BASELINE);
});

test('a save of the whole computer becomes the one that scheduled checks use', async ({ page }) => {
  await openSave(page, windowsWith(numbered(3)), { native: true });
  await saveCapture(page);
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('test:endstate-gui-settings')!));
  expect(settings.scheduleManifestPath).toMatch(/desk\.endstate$/);
});

test('a capture that cannot be read back is not saved without its settings', async ({ page }) => {
  await openSave(page);
  await page.getByRole('button', { name: 'List' }).click();
  await leaveOut(page, 'Example App 1');
  await page.evaluate(() => {
    const core = (window as any).__TAURI__.core;
    const invoke = core.invoke;
    core.invoke = (command: string, args: unknown) => {
      if (command === 'read_file_base64') throw new Error('Read failed');
      return invoke(command, args);
    };
  });
  const downloads: string[] = [];
  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  await saveButton(page).click();
  await expect(page.getByRole('alert')).toContainText('Could not read the capture file', { timeout: 20_000 });
  expect(downloads).toEqual([]);
});
