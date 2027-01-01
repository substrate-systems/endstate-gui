import { test, expect, type Page } from '@playwright/test';
import { openSaveScreen } from './helpers/ui-mode';

/**
 * "Manage this computer" from the door to an app's card, with the fake engine of `src/e2e/mock-manage.ts`.
 * The words and the states have their own unit tests; this one joins the parts in a real browser.
 */

async function start(page: Page, scene: string | null, save = 'C:/saves/example.zip') {
  await page.addInitScript(({ scene, save }) => {
    if (scene) (window as any).__ENDSTATE_E2E_MANAGE__ = scene;
    localStorage.setItem('test:endstate-gui-settings', JSON.stringify({ scheduleManifestPath: save || null }));
  }, { scene, save });
  await page.goto('/');
  await expect(page.getByTestId('intent-save')).toBeVisible();
}

const title = (page: Page) => page.getByTestId('manage-screen').getByRole('heading', { level: 1 });

test('leaves the door out when the engine has no scan', async ({ page }) => {
  await start(page, null);
  await expect(page.getByTestId('intent-setup')).toBeEnabled();
  await expect(page.getByTestId('intent-manage')).toHaveCount(0);
});

test('works with the keyboard alone, and brings the number to the door', async ({ page }) => {
  await start(page, 'usual');
  await expect(page.getByTestId('intent-manage')).toBeEnabled();
  await expect(page.getByTestId('manage-update-count')).toHaveCount(0);
  await page.getByTestId('intent-manage').press('Enter');

  await expect(title(page)).toHaveText('7 apps can be updated');
  await expect(title(page)).toBeFocused();
  for (const name of ['See them', 'Find an app', 'Icons', 'List', 'Amber Chat']) {
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toHaveAccessibleName(name);
  }

  // Down and up again, past the rows of the icons.
  await page.keyboard.press('ArrowDown');
  await expect(page.locator(':focus')).not.toHaveAccessibleName('Amber Chat');
  const app = await page.locator(':focus').getAttribute('aria-label');
  await page.keyboard.press('Enter');
  const card = page.getByRole('dialog');
  await expect(card).toBeVisible();
  await expect(card.getByRole('button')).toHaveText(['Close']);
  await expect(card.getByRole('button')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(page.locator(':focus')).toHaveAccessibleName(app!);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('intent-manage')).toBeFocused();
  await expect(page.getByTestId('manage-update-count')).toContainText('7 apps can be updated');
  await page.reload();
  await expect(page.getByTestId('manage-update-count')).toContainText('7 apps can be updated');
});

for (const [width, height] of [[800, 600], [1152, 752]] as const) {
  test(`${width === 800 ? 'small-manage' : 'manage'}: shows all of the screen at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'many');
    await page.getByTestId('intent-manage').click();
    await expect(title(page)).toHaveText('31 apps can be updated');
    await expect(page.getByRole('button', { name: /\d+ not fully checked$/ })).toBeInViewport({ ratio: 1 });
    for (const name of ['Daily check', 'Check again']) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    // The last app can be reached.
    const last = page.locator('[data-app]').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.9 });
  });
}

for (const [width, height] of [[800, 600], [1152, 752]] as const) {
  test(`what nobody looked at is a whole line at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'system_packages');
    await page.getByTestId('intent-manage').click();
    const line = page.getByTestId('manage-not-looked-at');
    await expect(line).toBeAttached();
    await line.scrollIntoViewIfNeeded();
    await expect(line).toBeInViewport({ ratio: 1 });
    // The buttons at the foot stay in sight, and none of them lies over the line.
    expect(await line.evaluate((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return [top + 2, (top + bottom) / 2, bottom - 2].every((y) => element.contains(document.elementFromPoint((left + right) / 2, y)));
    })).toBe(true);
  });
}

test('offers a save before the first one', async ({ page }) => {
  await start(page, 'few', '');
  await page.getByTestId('intent-manage').click();
  await page.getByTestId('manage-screen').getByRole('button', { name: 'Save this computer' }).click();
  await expect(page.getByTestId('save-flow')).toBeVisible();
});

test('leads from the changes of the daily check to the apps', async ({ page }) => {
  await start(page, 'check_found');
  const lines = page.getByTestId('start-lines').getByRole('listitem');
  await expect(lines).toHaveText([/The daily check found 3 changes/, /Sign in to upload your save/]);
  await lines.first().getByRole('button', { name: 'See them' }).click();
  await expect(title(page)).toHaveText('7 apps can be updated');
});

test('has its last look at once for a person who only went to Save', async ({ page }) => {
  await start(page, 'scanning');
  await page.getByTestId('intent-manage').click();
  await page.evaluate(() => (window as any).__endstate_e2e_release());
  await expect(title(page)).toHaveText('7 apps can be updated');
  await page.keyboard.press('Escape');
  // Save reads the computer now, and changes nothing before its file is written.
  await openSaveScreen(page);
  await page.getByRole('button', { name: /back/i }).first().click();
  await page.getByTestId('intent-manage').click();
  await expect(title(page)).toHaveText('7 apps can be updated');
  await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
});

test('knows the apps of the last look after the app started again', async ({ page }) => {
  await start(page, 'scanning');
  await page.getByTestId('intent-manage').click();
  await expect(page.locator('[data-app]')).toHaveCount(0);
  await page.evaluate(() => (window as any).__endstate_e2e_release());
  await expect(title(page)).toHaveText('7 apps can be updated');
  await expect.poll(() => page.evaluate(() => new Promise<number>((done) => {
    const opening = indexedDB.open('endstate-known-apps');
    opening.onsuccess = () => {
      const asked = opening.result.transaction('looks').objectStore('looks').count();
      asked.onsuccess = () => { opening.result.close(); done(asked.result); };
    };
  }))).toBe(1);

  await page.reload();
  await page.getByTestId('intent-manage').click();
  await expect(title(page)).toHaveText('Looking at this computer');
  await expect(page.getByTestId('manage-screen')).toContainText('You see your apps from');
  await expect(page.locator('[data-look-card=apps]')).toContainText('Looking for your apps');
  await expect(page.locator('[data-app]').first()).toBeVisible();
});
