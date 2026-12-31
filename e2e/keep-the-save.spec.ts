import { test, expect, type Page } from '@playwright/test';
import { openSaveScreen, saveButton } from './helpers/ui-mode';

/** The save that the engine keeps, from "Manage this computer", with `src/e2e/mock-saves.ts`. */

async function start(page: Page, saves: string) {
  await page.addInitScript((saves) => {
    Object.assign(window as any, { __ENDSTATE_E2E_MANAGE__: 'usual', __ENDSTATE_E2E_SAVES__: saves, __ENDSTATE_E2E_COMMANDS__: [] });
    localStorage.setItem('test:endstate-gui-settings', JSON.stringify({ scheduleManifestPath: 'C:/saves/example.zip', storageDestination: { kind: 'folder', path: 'C:/profiles' } }));
  }, saves);
  await page.goto('/');
  await expect(page.getByTestId('intent-manage')).toBeEnabled();
}

const title = (page: Page) => page.getByTestId('manage-screen').getByRole('heading', { level: 1 });
const commands = (page: Page) => page.evaluate(() => ((window as any).__ENDSTATE_E2E_COMMANDS__ as Array<{ command: string; args: string[] }>).map(({ command, args }) => [command, ...args].join(' ')));

test('saves what changed, takes it back, and turns the automatic save on, with the keyboard alone', async ({ page }) => {
  await start(page, 'off');
  await page.getByTestId('intent-manage').press('Enter');
  await expect(title(page)).toHaveText('7 apps can be updated');
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('Save them');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved 7 changes')).toBeVisible();
  await expect(title(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('Undo');
  await page.keyboard.press('Enter');
  await expect(page.getByText('8 changes since 1 Jan 2025, 7 not in your save yet')).toBeVisible();

  await page.getByRole('button', { name: 'Daily check' }).press('Enter');
  const theSwitch = page.getByRole('switch', { name: 'Keep it up to date' });
  // A second press of Enter must not turn anything on, so the close button comes first.
  await expect(page.locator(':focus')).toHaveAccessibleName('Close');
  await page.keyboard.press('Tab');
  await expect(theSwitch).toBeFocused();
  await expect(theSwitch).not.toBeChecked();
  await page.keyboard.press('Space');
  await expect(theSwitch).toBeChecked();
  expect(await commands(page)).toContain('schedule set --save-changes on');
  await page.keyboard.press('Escape');
  await expect(page.locator(':focus')).toHaveAccessibleName('Daily check');
});

for (const [width, height] of [[800, 600], [1152, 752]] as const) {
  test(`goes back to a save by hand from the history at ${width} by ${height}, with the keyboard alone`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'history');
    await page.getByTestId('intent-manage').press('Enter');
    await expect(title(page)).toHaveText('7 apps can be updated');
    await page.getByRole('button', { name: 'History' }).press('Enter');
    const history = page.getByTestId('history-screen');
    await expect(history.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(page.getByRole('banner')).toContainText('History');
    await history.getByRole('button', { name: /^Saved this computer 1 Jan 2025/ }).press('Enter');
    await history.getByRole('button', { name: 'Go back to this save' }).press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('The apps on this computer stay as they are');
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    await dialog.getByRole('button', { name: 'Go back to this save' }).press('Enter');
    await expect(history.getByText('Your save now', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await page.keyboard.press('Escape');
    await expect(page.locator(':focus')).toHaveAccessibleName('History');
    await expect(title(page)).toHaveText('7 apps can be updated');
    await expect(page.getByText(/^\d+ changes since 1 Jan 2025/)).toBeVisible();
  });
}

/** Saves this computer by hand, without the app `leftOut`. `copies` says whether the file can be written. */
async function saveByHand(page: Page, { leftOut = '', copies = true } = {}) {
  await openSaveScreen(page);
  if (leftOut) {
    await page.getByRole('button', { name: 'List' }).click();
    await page.getByRole('checkbox', { name: `Save ${leftOut}`, exact: true }).click();
  }
  await page.evaluate((copies) => {
    const answers: Record<string, unknown> = { check_file_exists: false, get_capture_cache_directory: 'C:/cache' };
    (window as any).__TAURI_INTERNALS__ = {
      invoke: async (command: string) => {
        if (command === 'copy_file' && !copies) throw new Error('The disk is full');
        return answers[command] ?? null;
      },
    };
  }, copies);
  await saveButton(page).click();
}

const saved = (page: Page) => page.getByRole('heading', { name: 'Saved', exact: true });
const notes = async (page: Page) => (await commands(page)).filter((one) => one.startsWith('saves keep'));

test('a save by hand is the one that Manage compares with', async ({ page }) => {
  await start(page, 'off');
  await saveByHand(page);
  await expect(saved(page)).toBeVisible();
  await expect.poll(() => notes(page)).toEqual([expect.stringMatching(/^saves keep --from C:.profiles.my-computer-.+\.endstate$/)]);
  await expect(page.getByText(/could not note it/)).toHaveCount(0);
  await page.evaluate(() => { delete (window as any).__TAURI_INTERNALS__; });
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByTestId('intent-manage').click();
  await expect(title(page)).toHaveText('7 apps can be updated');
  await expect(page.getByRole('button', { name: 'Save them' })).toHaveCount(0);
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByTestId('history-screen').getByRole('heading', { level: 2 })).toHaveText('Saved this computer');
});

test('a file that the engine cannot note is still saved', async ({ page }) => {
  await start(page, 'write_failed');
  await saveByHand(page);
  await expect(saved(page)).toBeVisible();
  await expect(page.getByText(/^Your file is saved, but Endstate could not note it for “Manage this computer”\. Endstate could not finish its copy of the save\. Nothing has changed\./)).toBeInViewport({ ratio: 1 });
  // It stands on the page, so it covers no button and goes when the person leaves.
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('a file that the engine refuses is no save for Manage, and the earlier ones stay', async ({ page }) => {
  await start(page, 'refused');
  await saveByHand(page);
  await expect(page.getByText(/^This save can't be used for “Manage this computer”\. The saves there stay as they are\. A restore would refuse the file as a whole/)).toBeVisible();
  await expect(page.getByText(/^Your file is saved/)).toHaveCount(0);
  await page.evaluate(() => { delete (window as any).__TAURI_INTERNALS__; });
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByTestId('intent-manage').click();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByTestId('history-screen').getByText('Your save now', { exact: true })).toBeVisible();
  await expect(page.getByTestId('history-screen')).toContainText('1 Jan 2025');
});

test('the engine hears nothing of a file that was not written', async ({ page }) => {
  await start(page, 'off');
  await saveByHand(page, { copies: false });
  await expect(page.getByRole('heading', { name: 'Your file was not saved' })).toBeVisible();
  expect(await notes(page)).toEqual([]);
});

test('a save with something left out is not the save of this computer', async ({ page }) => {
  await start(page, 'off');
  await saveByHand(page, { leftOut: 'Example Notes' });
  await expect(saved(page)).toBeVisible({ timeout: 20_000 });
  expect(await notes(page)).toEqual([]);
});
