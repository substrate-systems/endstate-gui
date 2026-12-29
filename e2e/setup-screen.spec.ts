import { expect, test, type Locator, type Page } from '@playwright/test';
import type { ApplyAction, EndstateCapabilitiesData, ProfileInspectionData } from '../src/types';
import { capabilitiesOf, type Answer, type FakeSetup } from '../src/test/fake-setup-engine';
import { installStandInEngine, type Asked, type Choices } from './helpers/stand-in-engine';
import { installButton, openApp, openSetupOf, setupCounts, setupIsReady, setupResult } from './helpers/ui-mode';
import { hasWideFont, useWideFont } from './helpers/wide-font';

/** What only a browser proves about Set up: the keyboard, the focus, and what moves. */

/** 300 apps: two need a replacement, one a licence, one comes from another source, and one is for the person to get. */
function setupWith(choices: Choices): FakeSetup {
  const app = (n: number, more: Partial<ApplyAction> = {}): ApplyAction => ({
    id: `example-${n}`, name: `Example App ${n}`, driver: 'nix', ref: `nixpkgs#example-${n}`, version: '1.0', status: 'to_install', reason: 'missing', ...more,
  });
  const other = (n: number, name: string): ApplyAction => {
    const sourceId = `winget:Example.App${n}`;
    const { skip, alternative } = choices[sourceId] ?? {};
    const suggestions = [1, 2].map((i) => ({ id: `other-${n}-${i}`, name: `Other App ${n}.${i}`, note: 'It opens the same files.' }));
    if (alternative) return app(n, { name, ref: `nixpkgs#${alternative}`, mapping: { sourceId, class: 'lossy', alternative, suggestions } });
    const reason = skip ? 'excluded_by_profile' : 'unsupported_on_linux';
    return app(n, { name, ref: undefined, status: 'skipped', reason, mapping: { sourceId, class: 'unsupported', reason, suggestions } });
  };
  const licence = 'winget:Example.App3';
  const yes = choices[licence]?.allowUnfree;
  return {
    file: 'the same file for every choice',
    apps: [
      other(1, 'Example Draw'), other(2, 'Example Notes'),
      app(3, { ...(yes ? {} : { status: 'skipped', reason: 'unfree_consent_required' }), mapping: { sourceId: licence, class: 'exact', requiresUnfree: true, ...(yes ? {} : { reason: 'unfree_consent_required' }) } }),
      app(4, { otherSource: 'https://apps.example/list' }),
      app(5, { ref: undefined, driver: 'manual', status: 'skipped', reason: 'manual_required', manual: { instructions: 'Get it from its maker.' } }),
      ...Array.from({ length: 295 }, (_, i) => app(i + 6, i % 40 === 0 ? { status: 'present', reason: 'already_installed' } : {})),
    ],
    modules: [{ id: 'apps.example-7', name: 'Example App 7', owners: ['example-7'] }, { id: 'apps.example-8', name: 'Example App 8', owners: ['example-8'] }],
    own: [{ type: 'copy', source: './files/a.conf', target: '~/.config/example/a.conf' }],
  };
}

/** What the engine says of the file by itself. */
function contentsOf({ apps, modules = [] }: FakeSetup, manifestPath: string): ProfileInspectionData {
  const rowOf = (id: string) => `app:${id}`;
  const withSettings = new Set(modules.flatMap(({ owners }) => owners ?? []));
  return {
    profile: { name: 'test-profile', capturedAt: '2026-01-01T12:00:00Z', manifestVersion: 1, manifestPath },
    summary: { appCount: apps.length, settingsRowCount: modules.length, verifiedSettingsAppCount: modules.length, unidentifiedSettingsRowCount: 0 },
    apps: apps.map((app) => ({ id: rowOf(app.id!), manifestAppId: app.id!, displayName: app.name!, packageRefs: [], hasSettings: withSettings.has(app.id!) })),
    settingsApps: modules.map(({ id, name, owners }) => {
      const appId = rowOf(owners![0]);
      return { id: `settings:${id}`, displayName: name!, associationStatus: 'included', ownerId: appId, appId, appIncluded: true, packageRefs: [], moduleIds: [id], candidateAppIds: [appId], capturedEntryCount: 1 };
    }),
    warnings: [],
  };
}

/** The app with the stand-in engine. `change`: what is different on this computer. */
async function openWithEngine(page: Page, change = (setup: FakeSetup, _args: string[]) => setup): Promise<string[][]> {
  await useWideFont(page);
  const said = capabilitiesOf({ os: 'linux' });
  const undo = { rollback: { supported: true, flags: ['--dry-run', '--to'] }, revert: { supported: true, flags: ['--dry-run'] } };
  const setupOf = ({ choices, args }: Asked) => change(setupWith(choices), args);
  const calls = await installStandInEngine(page, (asked) => ({ setup: setupOf(asked), capabilities: { ...said, commands: { ...said.commands, ...undo }, features: { ...said.features, profileInspection: true } } as EndstateCapabilitiesData }), {
    also: (asked) => {
      const dryRun = asked.args.includes('--dry-run');
      if (asked.command === 'rollback') return { dryRun, removedRefs: setupOf(asked).apps.filter(({ status }) => status === 'to_install').map(({ ref }) => ref), settings: [] };
      if (asked.command === 'profile' && asked.args[0] === 'inspect') return contentsOf(setupOf(asked), asked.args[1]) as unknown as Answer['data'];
      if (asked.command === 'revert') return { dryRun, results: [], summary: { reverted: 0, skipped: 0, failed: 0 } };
      return undefined;
    },
  });
  await openApp(page);
  await expect.poll(() => hasWideFont(page)).toBe(true);
  return calls;
}

/** What has the focus is in the window, and nothing lies over it. */
async function expectFocusInSight(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element || element === document.body) return 'nothing has the focus';
    const name = element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 60);
    const { left, right, top, bottom } = element.getBoundingClientRect();
    if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) return `outside of the window: ${name}`;
    const over = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    return !over || element.contains(over) || over.contains(element) ? 'in sight' : `covered: ${name}`;
  })).toBe('in sight');
}

/** All of it is in the window, and nothing lies over a part of it. */
async function expectWholeInSight(target: Locator) {
  await expect.poll(() => target.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const [x, y] = [(left + right) / 2, (top + bottom) / 2];
    return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight
      && [[x, y], [x, top + 3], [x, bottom - 3]].every(([atX, atY]) => element.contains(document.elementFromPoint(atX, atY)));
  }), { message: String(target) }).toBe(true);
}

/** Go to it with Tab, or back to it with Shift and Tab. Every stop on the way has to be in sight. */
async function tabTo(page: Page, target: Locator, most = 25) {
  await expect(target).toBeVisible();
  // Tab stops at a group of options only a moment after it is there. No person is that fast.
  const options = target.locator('xpath=ancestor::*[@role="radiogroup"]');
  if (await options.count() > 0) await expect(options).toHaveAttribute('tabindex', '0');
  const isBefore = await target.evaluate((element) => !!(document.activeElement!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING));
  for (let i = 0; i <= most; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(isBefore ? 'Shift+Tab' : 'Tab');
    await expectFocusInSight(page);
  }
  throw new Error(`Tab does not reach ${target} in ${most} steps`);
}

/** The apps move softly to the next part. */
const scrollRests = (page: Page) => page.getByRole('group', { name: 'Apps', exact: true }).evaluate((area) => new Promise<void>((done) => {
  let before = -1;
  const look = () => { if (area.scrollTop === before) return done(); before = area.scrollTop; setTimeout(look, 60); };
  look();
}));

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });

for (const size of [{ width: 800, height: 600 }, { width: 1152, height: 752 }]) {
  test(`the keyboard alone leads from the start to the undo at ${size.width} by ${size.height}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    const calls = await openWithEngine(page);
    const press = async (target: Locator, key = 'Enter') => { await tabTo(page, target); await page.keyboard.press(key); };

    await press(page.getByTestId('intent-setup'));
    await press(page.getByTestId('profile-card-test-profile').getByRole('button', { name: /^test-profile/ }));
    await setupIsReady(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

    // Every app is reached, also the ones below the edge, and a card leads back to its app.
    const apps = page.locator('[data-app]');
    await tabTo(page, apps.first());
    await page.keyboard.press('ArrowRight');
    await expect(apps.nth(1)).toBeFocused();
    const more = button(page, 'More below');
    if (await more.count()) {
      await tabTo(page, more);
      // Two presses each time: the second one comes while the apps still move.
      for (let i = 0; i < 20 && await more.count(); i++) {
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');
        await scrollRests(page);
      }
      await expect(more).toHaveCount(0);
      await expect(page.locator('[data-app]:focus')).toBeInViewport({ ratio: 1 });
    }
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-app]:focus')).toBeVisible();

    // An app from an unusual place comes with a tick of the person, beside its source.
    await press(setupCounts(page).getByRole('button', { name: '1 to look at first' }));
    await press(button(page, 'List'));
    const fromElsewhere = page.getByRole('checkbox', { name: 'Install “Example App 4”', exact: true });
    await expect(page.getByRole('region', { name: 'To look at first, 1' })).toContainText('From apps.example');
    await press(fromElsewhere, 'Space');
    await setupIsReady(page);
    await expect(fromElsewhere).toBeChecked();
    await expect(fromElsewhere).toBeFocused();
    await expectFocusInSight(page);
    await press(button(page, 'Icons'));

    // The settings, and what stands behind them.
    await press(page.getByRole('switch', { name: 'Bring the settings' }), 'Space');
    await setupIsReady(page);
    await expect(page.getByRole('switch', { name: 'Bring the settings' })).toBeChecked();
    await expect(page.getByRole('switch', { name: 'Bring the settings' })).toBeFocused();
    await press(button(page, /^See them: .*2 apps/));
    await expect(page.getByRole('dialog').getByRole('heading').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button(page, /^See them: .*2 apps/)).toBeFocused();

    // One app at a time: a replacement, then none for the second one.
    await press(button(page, 'Choose 2 replacements'));
    await expect(heading(page, 'What should replace Example Draw?')).toBeFocused();
    // One press takes an option. Then the question about the next app has the focus, so that a second press takes nothing.
    await press(button(page, 'Other App 1.2'));
    await expect(heading(page, 'What should replace Example Notes?')).toBeFocused();
    await press(button(page, 'Don’t install'));
    await setupIsReady(page);
    await expectFocusInSight(page);
    await press(button(page, 'Go through 1 licence'));
    await expect(heading(page, 'Install Example App 3?')).toBeFocused();
    await press(button(page, 'Accept and install'));
    await setupIsReady(page);

    // A choice in the card of an app. The engine looks again, and the person is where they were.
    await tabTo(page, page.getByRole('searchbox', { name: 'Find an app' }));
    await page.keyboard.type('notes');
    await press(page.locator('[data-app]:not(:disabled)').first());
    const inCard = page.getByRole('dialog').getByRole('radio', { name: 'Other App 2.1' });
    await tabTo(page, page.getByRole('dialog').getByRole('radio', { name: 'Don’t install' }));
    await page.keyboard.press('ArrowDown', { delay: 80 });
    await setupIsReady(page);
    await expect(inCard).toBeChecked();
    await expect(inCard).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-app]:focus')).toHaveAccessibleName(/^Example Notes,/);
    await tabTo(page, page.getByRole('searchbox', { name: 'Find an app' }));
    await page.keyboard.press('Escape');

    const count = /\d+/.exec((await installButton(page).textContent())!)![0];
    await press(installButton(page));
    await expect(setupResult(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    const run = calls.filter(([command, ...args]) => command === 'apply' && !args.includes('--dry-run'));
    expect(run).toHaveLength(1);
    expect(run[0][run[0].indexOf('--only') + 1].split(',').filter((id) => setupWith({}).apps.some((app) => app.id === id && app.status !== 'present'))).toHaveLength(Number(count));

    await press(button(page, 'Undo'));
    await expect(heading(page, /Undo/)).toBeFocused();
    await press(page.getByTestId('step-buttons').getByRole('button', { name: /^Undo/ }));
    await expect(button(page, 'Done')).toBeVisible({ timeout: 15_000 });
    await expectFocusInSight(page);
    await press(button(page, 'Done'));
    await expect(setupResult(page)).toBeVisible();
    await expect(page.getByTestId('since')).toBeVisible();
    await expect(heading(page, /./)).toBeFocused();
    await expectFocusInSight(page);
  });
}

for (const size of [{ width: 800, height: 600 }, { width: 1152, height: 752 }]) {
  test(`what the one-time setup asks stands where the person answers it at ${size.width} by ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    const warningOf = (code: string, message: string) => ({ code: `backend_setup_${code}`, driver: 'nix', message });
    let state: 'needed' | 'terminal' | 'cancelled' | 'set up' = 'terminal';
    const calls = await openWithEngine(page, (setup, args) => {
      if (args.includes('--bootstrap-backends')) state = state === 'needed' ? 'cancelled' : 'set up';
      if (state === 'set up') return setup;
      const only = args[args.indexOf('--only') + 1]?.split(',');
      const waits = (app: ApplyAction) => (Number(app.id.split('-')[1]) > 280 && app.status === 'to_install' ? { ...app, status: 'skipped', reason: 'backend_unavailable' } : app);
      // The engine counts the waiting programs that the lists of the run have.
      const programs = setup.apps.map(waits).filter(({ id, reason }) => reason === 'backend_unavailable' && (!args.includes('--only') || only.includes(id))).length;
      const words = {
        needed: ['required', `${programs} programs need a setup that happens once on this computer and needs the administrator password.`],
        terminal: ['manual', `${programs} programs need a setup that happens once on this computer and needs the administrator password. Run this command in a terminal, then try again: \`example-tool setup --once\``],
        cancelled: ['cancelled', `The one-time setup was cancelled, so ${programs} programs were skipped. To finish it, apply again and enter the administrator password.`],
      }[state];
      return { ...setup, apps: setup.apps.map(waits), warnings: [warningOf(words[0], words[1])] };
    });
    const region = page.getByRole('region', { name: 'One-time setup' });
    const settings = page.getByRole('switch', { name: 'Bring the settings' });

    // A setup that only a terminal can do: the command is there to copy, and the settings are still in sight.
    await openSetupOf(page);
    await setupIsReady(page);
    for (const part of [region, region.getByText('example-tool setup --once', { exact: true }), region.getByRole('button', { name: 'Copy command' }), installButton(page), settings]) await expectWholeInSight(part);
    // The question and the count below the apps are about the same apps.
    const waiting = Number(/(\d+) (?:need the )?one-time setup/.exec(await setupCounts(page).innerText())![1]);
    await expect(region).toContainText(`${waiting} programs need`);
    // What stands below the settings can be scrolled past the buttons, all of it.
    const own = page.locator('[data-part=own]');
    await expect(own).toContainText('This setup writes 1 file itself');
    await settings.hover();
    await page.mouse.wheel(0, 2000);
    await expectWholeInSight(own);
    await expectWholeInSight(button(page, 'See them: This setup writes 1 file itself'));
    state = 'needed';
    await region.getByRole('button', { name: 'Check again' }).click();

    const go = button(page, /^Set up and install \d+ apps$/);
    for (const part of [region, go, button(page, /^Install \d+ without a password$/), settings]) await expectWholeInSight(part);
    await expect(region).toContainText(`${waiting} of these apps need it`);
    await region.getByRole('button', { name: 'See them: Your password, once' }).click();
    await expect(page.getByRole('dialog', { name: 'Programs that wait for the setup' }).getByRole('listitem')).toHaveCount(9);
    await page.keyboard.press('Escape');

    // The person closed the question for the password. The way to a second try is where the result says so.
    await go.click();
    await expect(setupResult(page)).toBeVisible({ timeout: 20_000 });
    await expect(region).toContainText('was cancelled');
    for (const part of [region, region.getByRole('button', { name: 'Try again' }), button(page, 'Later')]) await expectWholeInSight(part);
    await region.getByRole('button', { name: 'Try again' }).click();
    await expect(setupResult(page)).toBeVisible({ timeout: 20_000 });
    await expect(region).toHaveCount(0);
    expect(calls.filter(([command, ...args]) => command === 'apply' && args.includes('--bootstrap-backends'))).toHaveLength(2);
  });
}

test('nothing moves for a person who asked for less motion', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWithEngine(page);
  await page.evaluate(() => { (window as any).__holdAt = 'Example App 40'; });
  // A colour may still fade. That is no movement. The ring of the work turns on, slowly, because it says that Endstate is at work.
  const moving = () => page.evaluate(() => document.getAnimations()
    .filter((animation) => animation.playState === 'running' && Number(animation.effect?.getComputedTiming().duration) > 1)
    .filter((animation) => (animation as CSSAnimation).animationName !== 'spin' || Number(animation.effect?.getComputedTiming().duration) < 2400)
    .filter((animation) => !(animation instanceof CSSTransition) || !/color|opacity|shadow|fill|stroke|gradient|^filter$/.test(animation.transitionProperty))
    .map((animation) => `${(animation as CSSAnimation).animationName ?? (animation as CSSTransition).transitionProperty}: ${((animation.effect as KeyframeEffect).target as HTMLElement).className}`));
  await openSetupOf(page);
  expect(await moving()).toEqual([]);
  await page.locator('[data-app]').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await moving()).toEqual([]);
  await page.keyboard.press('Escape');

  await installButton(page).click();
  await expect(page.locator('[data-look=busy]')).toHaveCount(1);
  expect(await moving()).toEqual([]);
  // The state is in the picture and in the words, not only in the movement.
  await expect(page.locator('[data-look=busy]')).toHaveAccessibleName('Example App 40, at work');
  await page.evaluate(() => { (window as any).__goOn(); });
  await expect(setupResult(page)).toBeVisible({ timeout: 20_000 });
  expect(await moving()).toEqual([]);
});

test('an app that is done looks done while the others still wait', async ({ page }) => {
  await openWithEngine(page);
  await page.evaluate(() => { (window as any).__holdAt = 'Example App 40'; });
  await openSetupOf(page);
  await installButton(page).click();
  const done = page.getByRole('button', { name: /, done$/ }).first();
  await expect(done).toBeAttached();
  const colourOf = (tile: Locator) => tile.locator('[aria-hidden] > span').first().evaluate((picture) => { const { opacity, filter } = getComputedStyle(picture); return { opacity, filter }; });
  await expect.poll(() => colourOf(done)).toEqual({ opacity: '1', filter: 'none' });
  await expect.poll(() => colourOf(page.locator('[data-look=wait]').first())).toEqual({ opacity: '0.3', filter: 'saturate(0.3)' });
});

for (const size of [{ width: 800, height: 600 }, { width: 1152, height: 752 }]) {
  test(`"About this save" keeps its place when the look ends at ${size.width} by ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openWithEngine(page, (setup) => ({ ...setup, apps: setup.apps.slice(5), own: [] }));
    await page.evaluate(() => {
      const places: Array<{ looks: boolean; x: number; y: number }> = (window as any).__places = [];
      const note = () => {
        const about = [...document.querySelectorAll('button')].find((one) => one.textContent === 'About this save');
        if (about) {
          const { x, y } = about.getBoundingClientRect();
          places.push({ looks: !document.querySelector('[data-testid=setup-flow-apply]'), x, y });
        }
        requestAnimationFrame(note);
      };
      note();
    });
    // The app has read the file by the time a person presses it.
    await page.getByTestId('intent-setup').click();
    const card = page.getByTestId('profile-card-test-profile');
    await expect(card).toContainText('295 apps');
    await card.getByRole('button').first().click();
    await setupIsReady(page);
    // The place is noted once in a frame, and the next one can still be to come.
    await page.waitForFunction(() => (window as any).__places.at(-1)?.looks === false);
    const places: Array<{ looks: boolean; x: number; y: number }> = await page.evaluate(() => (window as any).__places);
    const during = places.filter(({ looks }) => looks).slice(-1)[0];
    const after = places.slice(-1)[0];
    expect(during).toBeDefined();
    expect(after.looks).toBe(false);
    expect(Math.abs(after.y - during.y), JSON.stringify({ during, after })).toBeLessThanOrEqual(2);
    expect(Math.abs(after.x - during.x), JSON.stringify({ during, after })).toBeLessThanOrEqual(12);
  });
}
