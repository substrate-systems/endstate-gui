import { expect, test, type Page } from '@playwright/test';
import type { ApplyAction, EndstateCapabilitiesData } from '../src/types';
import { capabilitiesOf, type FakeModule, type FakeSetup } from '../src/test/fake-setup-engine';
import { installStandInEngine, type Choices } from './helpers/stand-in-engine';
import { installButton, openApp, openSetupOf, runSetup } from './helpers/ui-mode';
import { hasWideFont, useWideFont } from './helpers/wide-font';

/** A save with many apps: the apps are the page. Only a browser has the sizes. */

/** 170 invented apps, some in each group that a setup knows, and settings that cannot come to this system. */
function largeSetup(choices: Choices = {}): FakeSetup {
  let n = 0;
  const some = (count: number, more: (id: string, sourceId: string) => Partial<ApplyAction>): ApplyAction[] => Array.from({ length: count }, () => {
    n += 1;
    const id = `example-${n}`;
    return { id, name: `Example App ${n}`, driver: 'flatpak', ref: `org.example.App${n}`, version: '1.0', status: 'to_install', reason: 'missing', ...more(id, `winget:Example.App${n}`) };
  });
  const skipped = (reason: string, mapping: Record<string, unknown>) => (_id: string, sourceId: string) => ({ ref: undefined, status: 'skipped', reason, mapping: { sourceId, class: 'unsupported', reason, ...mapping } }) as Partial<ApplyAction>;
  const ready = some(26, () => ({}));
  const once = some(16, (id) => ({ driver: 'nix', ref: `nixpkgs#${id}`, status: 'skipped', reason: 'backend_unavailable' }));
  const here = some(8, () => ({ status: 'present', reason: 'already_installed' }));
  const other = { id: 'other', name: 'Other App', note: 'It opens the same files.' };
  const replace = some(38, (id, sourceId) => {
    // A few of the others lack something.
    const suggestions = [{ ...other, ...(n % 5 === 0 ? { facts: { lose: 'It cannot open old files.' } } : {}) }];
    if (choices[sourceId]?.alternative !== 'other') return skipped('unsupported_on_linux', { suggestions })(id, sourceId);
    // A person installs a system package themselves.
    if (n % 12 === 0) return { ref: undefined, status: 'skipped', reason: 'native_approval_unavailable', mapping: { sourceId, class: 'equivalent', alternative: 'other', reason: 'native_approval_unavailable', suggestions, native: { transport: 'dnf5', package: 'other-app' } } } as Partial<ApplyAction>;
    return { ref: `org.example.Other${n}`, name: `Other App ${n}`, mapping: { sourceId, class: 'equivalent', outcome: 'stand_in', alternative: 'other', suggestions } } as Partial<ApplyAction>;
  });
  const licence = some(4, (id, sourceId) => ({ driver: 'nix', ref: `nixpkgs#${id}`, status: 'skipped', reason: 'unfree_consent_required', mapping: { sourceId, class: 'exact', requiresUnfree: true, reason: 'unfree_consent_required' } }));
  const self = some(28, () => ({ ref: undefined, driver: 'manual', status: 'skipped', reason: 'manual_required', manual: { instructions: 'Get it from its maker.' } }));
  const behind = some(50, skipped('unsupported_on_linux', {}));
  const settingsOf = (apps: ApplyAction[], more: Partial<FakeModule> = {}): FakeModule[] => apps.map(({ id, name }) => ({ id: `apps.${id}`, name: name!, owners: [id!], ...more }));
  return {
    oneTime: 'works',
    apps: [...ready, ...once, ...here, ...replace, ...licence, ...self, ...behind],
    modules: [
      ...settingsOf(ready.slice(0, 12)), ...settingsOf(replace.slice(0, 24), { fails: 'no_target' }),
      ...['shell', 'panel', 'wallpaper', 'keys', 'fonts', 'mouse'].map((part) => ({ id: `desktop.gnome-${part}`, name: part, fails: 'no_target' })),
    ],
    warnings: [{ code: 'backend_setup_required', driver: 'nix', message: '16 programs need a setup that happens once on this computer and needs the administrator password.' }] as FakeSetup['warnings'],
  };
}

async function open(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await useWideFont(page);
  await installStandInEngine(page, ({ choices }) => ({ setup: largeSetup(choices), capabilities: capabilitiesOf({ os: 'linux' }) as EndstateCapabilitiesData }));
  await openApp(page);
  await expect.poll(() => hasWideFont(page)).toBe(true);
  await openSetupOf(page);
  // The look can have its answer a moment before the board is drawn.
  await expect(page.locator('[data-app]')).toHaveCount(170);
}

/** How the apps lie: the size of an icon, the rows in sight, what the board and the page hide, and what lies half under the foot. */
const lies = (page: Page) => page.evaluate(() => {
  const board = document.querySelector<HTMLElement>('[role=group][aria-label=Apps]')!;
  const tiles = [...board.querySelectorAll<HTMLElement>('[data-app]')];
  const edge = Math.min(board.getBoundingClientRect().bottom, document.querySelector('[data-steps]')?.getBoundingClientRect().top ?? innerHeight);
  let scroller = board.parentElement!;
  while (scroller.parentElement && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
  return {
    icon: Math.min(...tiles.map((tile) => tile.offsetWidth)),
    empty: tiles.filter((tile) => !tile.querySelector('img') && !tile.textContent?.trim()).length,
    rows: new Set(tiles.map((tile) => tile.getBoundingClientRect()).filter(({ top, bottom }) => top >= board.getBoundingClientRect().top - 1 && bottom <= edge + 1).map(({ top }) => Math.round(top))).size,
    boardHides: board.scrollHeight - board.clientHeight,
    pageHides: scroller.scrollHeight - scroller.clientHeight,
  };
});

/** The lines of the page that the buttons at the foot cover for a part. */
const halfUnderFoot = (page: Page) => page.evaluate(() => {
  const foot = document.querySelector('[data-steps]')?.getBoundingClientRect();
  if (!foot) return ['no buttons'];
  const column = document.querySelector('[data-steps]')!.parentElement!;
  const lines: string[] = [];
  const walker = document.createTreeWalker(column, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim() || node.parentElement!.closest('[data-steps], .sr-only, [role=status], [aria-hidden]')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const { top, bottom, height } of range.getClientRects()) if (height > 0 && top < foot.top - 1 && bottom > foot.top + 1) lines.push(node.textContent.trim());
  }
  return lines;
});

test('all 170 apps are in sight before the run, in it and after it', async ({ page }) => {
  await open(page, { width: 1152, height: 752 });
  await expect.poll(() => lies(page)).toMatchObject({ boardHides: 0, pageHides: 0, empty: 0 });
  const before = await lies(page);
  expect(before.icon).toBeGreaterThanOrEqual(24);
  await expect(installButton(page)).toBeInViewport({ ratio: 1 });
  expect(await halfUnderFoot(page)).toEqual([]);

  // The run has more room than the questions before it, so its icons are larger, and then nothing moves.
  await page.evaluate(() => { (window as any).__holdAt = 'Example App 9'; });
  await installButton(page).click();
  await expect(page.locator('[data-look=busy]')).toHaveCount(1);
  await expect.poll(async () => (await lies(page)).icon).toBeGreaterThan(before.icon);
  await expect.poll(() => lies(page)).toMatchObject({ boardHides: 0, pageHides: 0, empty: 0 });
  const places = () => page.locator('[data-app]').evaluateAll((tiles) => tiles.map((tile) => { const { left, top } = tile.getBoundingClientRect(); return `${Math.round(left)},${Math.round(top)}`; }));
  await page.waitForTimeout(800);
  const first = await places();
  await page.evaluate(() => { (window as any).__holdAt = 'Example App 20'; (window as any).__goOn(); });
  await expect(page.locator('[data-look=busy]')).toHaveAccessibleName('Example App 20, at work');
  expect(await places()).toEqual(first);

  await page.evaluate(() => { (window as any).__goOn(); });
  await expect(page.getByRole('group', { name: 'The result' })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => lies(page)).toMatchObject({ boardHides: 0, pageHides: 0, empty: 0 });
  expect((await lies(page)).icon).toBeGreaterThanOrEqual(24);
  await expect.poll(() => halfUnderFoot(page)).toEqual([]);
});

test('nothing scrolls after Endstate chose for the person, and in the result', async ({ page }) => {
  await open(page, { width: 1152, height: 752 });
  await page.getByRole('button', { name: 'Let Endstate choose' }).click();
  await page.getByRole('button', { name: /^Tick all/ }).click();
  await page.getByRole('button', { name: /^Use / }).click();
  await expect(installButton(page)).toHaveText('Install 61 apps');
  await expect(page.getByText(/35 are another app than before/)).toBeVisible();
  await expect(page.getByText('3 apps need the administrator password')).toBeVisible();
  const isWhole = async () => {
    await expect.poll(() => lies(page)).toMatchObject({ boardHides: 0, pageHides: 0, empty: 0 });
    expect((await lies(page)).icon).toBeGreaterThanOrEqual(24);
  };
  await isWhole();
  await runSetup(page);
  await isWhole();
});

test('a small window shows at least four rows, and no line half under the buttons', async ({ page }) => {
  await open(page, { width: 800, height: 600 });
  const isGood = async () => {
    await expect.poll(async () => (await lies(page)).rows).toBeGreaterThanOrEqual(4);
    await expect.poll(() => halfUnderFoot(page)).toEqual([]);
    // One of them scrolls, never both.
    await expect.poll(async () => { const { boardHides, pageHides } = await lies(page); return Math.min(boardHides, pageHides); }).toBeLessThanOrEqual(1);
    expect((await lies(page)).icon).toBeGreaterThanOrEqual(24);
  };
  await isGood();
  await expect(installButton(page)).toBeInViewport({ ratio: 1 });

  // What the system asks stands with the buttons. A press by its place, so that nothing scrolls before it.
  const { x, y } = (await page.getByRole('button', { name: 'Set it up' }).boundingBox())!;
  await page.mouse.click(x + 10, y + 10);
  await expect(page.getByText('Your password, once')).toBeInViewport({ ratio: 1 });
  await isGood();
  await runSetup(page);
  await isGood();
});
