import { expect, test, type Page } from '@playwright/test';
import { capabilitiesOf } from '../src/test/fake-setup-engine';
import { PROGRAMS } from '../src/test/save-engine/stand-in';
import { installStandInEngine } from './helpers/stand-in-engine';
import { openApp, openSaveScreen, openSetupOf, setupIsReady } from './helpers/ui-mode';

/** What only a browser proves about the colours of the computer and about the smallest window. */

/** Each text in sight that is hard to read on what is behind it, with its contrast. WCAG AA: 3 for large letters, else 4.5. */
const hardToRead = (page: Page) => page.evaluate(() => {
  type Colour = [number, number, number, number];
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const read = (colour: string): Colour => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = colour;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = ([r, g, b, a]: Colour, [x, y, z]: Colour): Colour => [r * a + x * (1 - a), g * a + y * (1 - a), b * a + z * (1 - a), 1];
  const light = (colour: Colour) => {
    const [r, g, b] = colour.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const found: string[] = [];
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const words = texts.currentNode.textContent!.trim();
    const at = texts.currentNode.parentElement!;
    const { width, height } = at.getBoundingClientRect();
    if (!words || width <= 1 || height <= 1 || at.closest('[aria-hidden="true"], :disabled, script') || !at.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const layers: HTMLElement[] = [];
    for (let one: HTMLElement | null = at; one; one = one.parentElement) layers.unshift(one);
    const behind = layers.reduce((below, one) => over(read(getComputedStyle(one).backgroundColor), below), [255, 255, 255, 1] as Colour);
    const { color, fontSize, fontWeight } = getComputedStyle(at);
    const [a, b] = [light(over(read(color), behind)), light(behind)].sort((x, y) => y - x);
    const isLarge = parseFloat(fontSize) >= 24 || (parseFloat(fontSize) >= 18.66 && Number(fontWeight) >= 700);
    const ratio = (a + 0.05) / (b + 0.05);
    if (ratio < (isLarge ? 3 : 4.5)) found.push(`${words}: ${ratio.toFixed(2)}`);
  }
  return found;
});

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const WHITE = 'rgb(255, 255, 255)';

async function start(page: Page, scene: string) {
  await page.addInitScript((scene) => {
    (window as any).__ENDSTATE_E2E_MANAGE__ = scene;
    localStorage.setItem('test:endstate-gui-settings', JSON.stringify({ scheduleManifestPath: 'C:/saves/example.zip' }));
  }, scene);
  await page.goto('/');
  await expect(page.getByTestId('intent-manage')).toBeEnabled();
}

test.describe('the light colours', () => {
  test.use({ colorScheme: 'light' });

  test('light-home: has the colours of the computer, and changes with them at once', async ({ page }) => {
    await start(page, 'check_found');
    await expect(page.getByTestId('start-lines').getByRole('listitem')).toHaveCount(2);
    expect(await background(page)).toBe(WHITE);
    await expect.poll(() => hardToRead(page)).toEqual([]);

    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await background(page)).toBe('rgb(16, 15, 15)');
    await expect.poll(() => hardToRead(page)).toEqual([]);
  });

  test('light-save: every word can be read', async ({ page }) => {
    const settings = Object.fromEntries(Object.keys(PROGRAMS).map((id) => [id, 'none' as const]));
    const flatpak = [1, 2, 3, 4].map((n) => [`org.example.App${n}`, `Example App ${n}`] as const);
    await installStandInEngine(page, () => ({ computer: { system: 'linux', settings, flatpak }, capabilities: capabilitiesOf() }));
    await openApp(page);
    await openSaveScreen(page);
    expect(await background(page)).toBe(WHITE);
    await expect.poll(() => hardToRead(page)).toEqual([]);
  });

  test('light-setup: every word can be read', async ({ page }) => {
    const apps = [1, 2, 3, 4].map((n) => ({ id: `example-${n}`, name: `Example App ${n}`, driver: 'nix', ref: `nixpkgs#example-${n}`, version: '1.0', status: 'to_install', reason: 'missing' }) as const);
    await installStandInEngine(page, () => ({ setup: { file: 'one file', apps }, capabilities: capabilitiesOf({ os: 'linux' }) }));
    await openApp(page);
    await openSetupOf(page, 'test-profile');
    await setupIsReady(page);
    expect(await background(page)).toBe(WHITE);
    await expect.poll(() => hardToRead(page)).toEqual([]);
  });

  test('light-manage: every word can be read, and the place of the keyboard is seen', async ({ page }) => {
    await start(page, 'usual');
    await page.getByTestId('intent-manage').click();
    await expect(page.getByTestId('manage-screen').getByRole('heading', { level: 1 })).toHaveText('7 apps can be updated');
    expect(await background(page)).toBe(WHITE);
    await expect.poll(() => hardToRead(page)).toEqual([]);

    await page.keyboard.press('Tab');
    // Dark, as the letters are. `--ring` of the brand would be hard to see here.
    await expect.poll(() => page.locator(':focus').evaluate((button) => { const { boxShadow, outlineColor } = getComputedStyle(button); return `${boxShadow} ${outlineColor}`; })).toContain('rgb(15, 23, 41)');
  });
});

test('small-home: shows the whole start screen in the smallest window, also with two lines below the doors', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await start(page, 'check_found');
  for (const kind of ['save', 'setup', 'manage']) await expect(page.getByTestId(`intent-${kind}`)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
  const lines = page.getByTestId('start-lines').getByRole('listitem');
  await expect(lines).toHaveCount(2);
  await expect(lines.last()).toBeInViewport({ ratio: 1 });
});

test('small-save: shows every app, the counts and the button Save together in the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  const settings = Object.fromEntries(Object.keys(PROGRAMS).map((id) => [id, 'none' as const]));
  const flatpak = Array.from({ length: 108 }, (_, n) => [`org.example.App${n + 1}`, `Example App ${n + 1}`] as const);
  await installStandInEngine(page, () => ({ computer: { system: 'linux', settings, flatpak }, capabilities: capabilitiesOf() }));
  await openApp(page);
  await openSaveScreen(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-app]')).toHaveCount(108);
  await expect(page.locator('[data-app]').last()).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('group', { name: 'In this save' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport({ ratio: 1 });
});
