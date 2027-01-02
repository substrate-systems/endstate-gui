import { expect, test, type Locator, type Page } from '@playwright/test';
import type { ApplyAction } from '../src/types';
import { capabilitiesOf, type Answer, type FakeSetup } from '../src/test/fake-setup-engine';
import { installStandInEngine } from './helpers/stand-in-engine';
import { bringSettings, installButton, openApp, openSetupOf, runSetup } from './helpers/ui-mode';
import { hasWideFont, useWideFont } from './helpers/wide-font';

/** What asks something of the person, or answers a press, is never behind the buttons at the foot. Only a browser has the sizes. */

/** So many invented apps for Windows. The first two have settings, and the last of several cannot be installed. */
function setupOf(count: number): FakeSetup {
  const apps = Array.from({ length: count }, (_, at): ApplyAction => ({
    id: `example-${at + 1}`, name: at % 3 === 1 ? `Example Tool for Pictures ${at + 1}` : `Example ${at + 1}`, driver: 'winget', ref: `Example.App${at + 1}`, version: '1.0',
    ...(at === 2 && count > 3 ? { status: 'present', reason: 'already_installed' } : { status: 'to_install', reason: 'missing' }),
  } as ApplyAction));
  return {
    apps,
    modules: apps.slice(0, 2).map(({ id, name }) => ({ id: `apps.${id}`, name: name!, owners: [id!] })),
    ends: count > 1 ? { [`example-${count}`]: { status: 'failed', reason: 'install_failed', message: 'The installer ended with an error.' } } : {},
  };
}

/** One setting goes back, and the files of two others stay. */
const undoOf = (dryRun: boolean): Answer['data'] => ({
  dryRun, revertedRestoreRunId: 'run-1', revertCount: 1, skipCount: 2, failCount: 0, backupLocation: null,
  results: ['reverted', 'skip', 'skip'].map((status, at) => ({ id: `${at}`, type: 'revert', status, reason: null, targetPath: `\\\\?\\C:\\Example\\example-${at + 1}.json` })),
});

async function open(page: Page, count: number, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await useWideFont(page);
  const said = capabilitiesOf({ os: 'windows' });
  const capabilities = { ...said, commands: { ...said.commands, revert: { supported: true, flags: ['--dry-run'] } } } as typeof said;
  await installStandInEngine(page, () => ({ setup: setupOf(count), capabilities }), { also: ({ command, args }) => (command === 'revert' ? undoOf(args.includes('--dry-run')) : undefined) });
  await openApp(page);
  // The engine names its run, which the undo is about.
  await page.evaluate(() => {
    const engine = (window as any).__ENDSTATE_MOCK_ENGINE__;
    const run = engine.runEndstateStreaming;
    engine.runEndstateStreaming = async (settings: unknown, command: string, ...rest: unknown[]) => {
      const said = await run(settings, command, ...rest);
      if (command === 'apply' && said.envelope?.data) said.envelope.data.stateRunId = 'run-1';
      return said;
    };
  });
  await expect.poll(() => hasWideFont(page)).toBe(true);
  await openSetupOf(page);
  await expect(page.locator('[data-app]')).toHaveCount(count);
}

/** What of it a person cannot see, in pixels: behind the buttons at the foot, above the page, or outside a frame that scrolls. */
const hidden = (what: Locator) => what.evaluate((element) => {
  const { top, bottom } = element.getBoundingClientRect();
  let [first, last] = [0, element.closest('[data-steps]') ? innerHeight : document.querySelector('[data-steps]')?.getBoundingClientRect().top ?? innerHeight];
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (getComputedStyle(at).overflowY === 'visible') continue;
    const frame = at.getBoundingClientRect();
    [first, last] = [Math.max(first, frame.top), Math.min(last, frame.bottom)];
  }
  return Math.round(Math.max(0, first - top) + Math.max(0, bottom - last));
});
const isInSight = async (what: Locator) => {
  await expect(what).toBeVisible();
  await expect.poll(() => hidden(what), { message: `${what} is in sight` }).toBeLessThanOrEqual(1);
};

for (const size of [{ width: 1152, height: 752 }, { width: 800, height: 600 }]) {
  for (const count of [1, 3, 6, 12, 30, 80, 160]) {
    test(`${count} apps at ${size.width} by ${size.height}: no question and no answer behind the buttons`, async ({ page }) => {
      await open(page, count, size);
      const bring = page.getByRole('switch', { name: /^Bring back / });
      await isInSight(bring);
      await isInSight(installButton(page));
      await bringSettings(page);
      await isInSight(bring);

      await page.evaluate(() => { (window as any).__holdAt = 'Example 1'; });
      await installButton(page).click();
      // What Endstate does now, with its picture.
      await isInSight(page.getByText('Installing from Winget', { exact: false }).last());
      await page.evaluate(() => { (window as any).__goOn(); });
      await expect(page.getByRole('group', { name: 'The result' })).toBeVisible({ timeout: 20_000 });

      // A result opens at its heading, whatever stands below it.
      const heading = page.getByRole('heading', { level: 1 });
      await isInSight(heading);
      if (count > 1) await isInSight(page.getByRole('region', { name: 'Left for you' }).getByRole('button', { name: 'Try again' }));
      await isInSight(page.locator('[data-part=settings]'));
      await isInSight(heading);
      await page.getByRole('button', { name: 'Check it' }).click();
      const answer = page.getByRole('region', { name: 'Check of this setup' });
      await isInSight(answer.getByText(/^(Everything that was checked is here|Something is missing)$/));
      await expect(answer).toBeFocused();

      await page.getByRole('button', { name: 'Undo the settings' }).click();
      await expect(page.getByRole('heading', { name: /^Undo the settings/ })).toBeVisible();
      await isInSight(page.getByText('Show the files'));
      const undo = page.getByTestId('step-buttons').getByRole('button', { name: 'Undo the settings' });
      await isInSight(undo);
      await undo.click();
      await isInSight(page.getByRole('heading', { name: 'The settings are back' }));
      await isInSight(page.getByText('example-3.json', { exact: true }));
      await expect(page.getByText('\\\\?\\')).toHaveCount(0);
    });
  }
}

test('with few apps their names stay as long as there is room, and then the icons give way', async ({ page }) => {
  await open(page, 3, { width: 1152, height: 752 });
  await expect(page.locator('[data-app]').filter({ hasText: 'Example Tool for Pictures 2' })).toBeVisible();
  await runSetup(page);
  await expect(page.locator('[data-app]').filter({ hasText: 'Example 1' })).toBeVisible();
});
