import { test, expect, type Page } from '@playwright/test';

/**
 * Updating apps from "Manage this computer", with the fake engine of `src/e2e/mock-updates.ts`.
 * Each app of a run waits until the test lets it go on.
 */

async function start(page: Page, updates: string, { slow = false, scene = 'usual', title: first = '7 apps can be updated', saves = undefined as string | undefined } = {}) {
  await page.addInitScript(({ updates, slow, scene, saves }) => {
    Object.assign(window as any, { __ENDSTATE_E2E_MANAGE__: scene, __ENDSTATE_E2E_UPDATES__: updates, __ENDSTATE_E2E_FILES__: {}, __ENDSTATE_E2E_STEPS__: slow, ...(saves && { __ENDSTATE_E2E_SAVES__: saves }) });
    localStorage.setItem('test:endstate-gui-settings', JSON.stringify({ scheduleManifestPath: 'C:/saves/example.zip' }));
  }, { updates, slow, scene, saves });
  await page.goto('/');
  await page.getByTestId('intent-manage').click();
  await expect(title(page)).toHaveText(first);
}

const title = (page: Page) => page.getByTestId('manage-screen').getByRole('heading', { level: 1 });
/** Ends the work on one app, once the engine has begun with it. */
async function step(page: Page) {
  await page.waitForFunction(() => (window as any).__endstate_e2e_step);
  await page.evaluate(() => {
    const end = (window as any).__endstate_e2e_step;
    (window as any).__endstate_e2e_step = undefined;
    end();
  });
}

test('picks two apps and updates them with the keyboard alone', async ({ page }) => {
  await start(page, 'work', { slow: true });
  await page.getByRole('button', { name: 'Pick several' }).press('Enter');
  await expect(title(page)).toBeFocused();
  // The search, "Pick several", the two views, and then the apps.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('Amber Chat');
  for (const name of ['Cedar Notes', 'Harbour Chat']) {
    for (let i = 0; i < 40 && await page.locator(':focus').getAttribute('aria-label') !== name; i++) await page.keyboard.press('ArrowRight');
    await expect(page.locator(':focus')).toHaveAccessibleName(name);
    await page.keyboard.press('Space');
  }
  await expect(title(page)).toHaveText('2 apps picked');
  // The counts below the apps come first, then the button.
  const counts = page.getByRole('button', { name: /^\d+ (can be updated|changed|stay on their version|as you saved them|you update by hand|not fully checked)$/ });
  for (let left = await counts.count(); left >= 0; left--) await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('Update 2');
  await page.keyboard.press('Enter');
  // Nothing asks and no app is open, so the update starts.
  await expect(title(page)).toHaveText('Updating 2 apps');
  await expect(title(page)).toBeFocused();

  // The run goes on while the person is on the start screen, and the door says so.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('intent-manage')).toContainText('Updating 2 apps');
  await expect(page.getByTestId('manage-update-count')).toHaveCount(0);
  await step(page);
  await page.getByTestId('intent-manage').press('Enter');
  await expect(page.getByTestId('manage-run-line')).toHaveText('Harbour ChatUpdating');
  await step(page);
  await expect(title(page)).toHaveText('2 apps were updated');
  await page.getByRole('button', { name: 'Done', exact: true }).press('Enter');
  await expect(title(page)).toHaveText('5 apps can be updated');
});

for (const [width, height] of [[800, 600], [1152, 752]] as const) {
  test(`${width === 800 ? 'small-before and small-result' : 'manage-before and manage-said-no'}: shows every part of an update at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'questions', { slow: true });
    const fits = async (name: string) => {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    await fits('Update 7 apps');
    await page.getByRole('button', { name: 'Update 7 apps' }).click();
    await expect(title(page)).toHaveText('Update 7 apps?');
    await fits('Update 7 apps');
    await fits('Only the 5 that don’t ask');
    await page.getByRole('button', { name: 'Update 7 apps' }).click();
    await expect(page.getByTestId('manage-run-line')).toContainText('Cedar NotesUpdating. Windows may ask for your yes');
    await fits('Stop after this app');
    for (let i = 0; i < 7; i++) {
      await step(page);
      await page.waitForTimeout(50);
    }
    await expect(title(page)).toHaveText('6 apps were updated');
    await fits('Ask again: Cedar Notes');
    await fits('Done');
  });
}

test('manage-pick and manage-result: the history gives back what the person had, and an update goes on behind it', async ({ page }) => {
  await start(page, 'work', { slow: true, saves: 'on' });
  const throughHistory = async () => {
    await page.getByRole('button', { name: 'History', exact: true }).click();
    await expect(page.getByTestId('manage-screen')).toHaveCount(0);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  };
  await page.getByRole('button', { name: 'Pick several' }).click();
  await page.getByRole('button', { name: 'List', exact: true }).click();
  for (const name of ['Cedar Notes', 'Harbour Chat']) await page.getByRole('button', { name, exact: true }).click();
  await expect(title(page)).toHaveText('2 apps picked');
  await throughHistory();
  await expect(title(page)).toHaveText('2 apps picked');
  await expect(page.getByRole('button', { name: 'List', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Update 2' }).click();
  await expect(title(page)).toHaveText('Updating 2 apps');
  await step(page);
  await throughHistory();
  await expect(title(page)).toHaveText('Updating 2 apps');
  await step(page);
  await expect(title(page)).toHaveText('2 apps were updated');
  await throughHistory();
  await expect(title(page)).toHaveText('2 apps were updated');
});

test('leaves out an app without a known new version, and asks for the restart that is due', async ({ page }) => {
  await start(page, 'one_restart', { scene: 'unread_version', title: '6 apps can be updated' });
  await expect(page.getByRole('button', { name: '1 cannot be updated now' })).toBeVisible();
  await page.getByRole('button', { name: 'Update 6 apps' }).click();
  await expect(title(page)).toHaveText('5 apps were updated');
  await expect(page.getByText('Restart the computer to finish 1 update')).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(title(page)).toHaveText('Restart the computer to finish 1 update');
  await expect(page.getByRole('button', { name: /^Update \d/ })).toHaveCount(0);
  await page.getByRole('button', { name: '1 needs a restart' }).click();
  await expect(page.locator('[data-app]:not(:disabled)')).toHaveCount(1);
});

for (const [width, height] of [[800, 600], [1152, 752]] as const) {
  const tooHigh = (page: Page) => page.locator('main').evaluate((main) => main.scrollHeight - main.clientHeight);

  for (const [scene, count] of [['unread_version', 6], ['unread_versions', 2]] as const) {
    test(`needs no scrolling for the number of apps that cannot be updated at ${width} by ${height} (${scene})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await start(page, 'work', { scene, title: `${count} apps can be updated` });
      await expect(page.getByRole('button', { name: `${7 - count} cannot be updated now` })).toBeInViewport({ ratio: 1 });
      expect(await tooHigh(page)).toBeLessThanOrEqual(0);
      await page.getByRole('button', { name: 'List', exact: true }).click();
      await expect(page.getByRole('heading', { name: `Cannot be updated now, ${7 - count}` })).toBeAttached();
      expect(await tooHigh(page)).toBeLessThanOrEqual(0);
    });
  }

  test(`hides the line about an update that was cut off for good, and needs no scrolling for it at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'work', { scene: 'cut_off' });
    const line = page.getByTestId('manage-screen').locator('h1 + p');
    await expect(line).toHaveText(/^The update of Harbour Chat was interrupted\. Check that the app works\s*Hide$/);
    expect(await tooHigh(page)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Hide' }).press('Enter');
    await expect(line).not.toContainText('interrupted');
    await expect(title(page)).toBeFocused();
    await page.reload();
    await page.getByTestId('intent-manage').click();
    await expect(title(page)).toHaveText('7 apps can be updated');
    await expect(line).not.toContainText('interrupted');
  });

  test(`counts no update on the start screen that waits for a restart at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // The package manager offers the update again until the restart.
    await start(page, 'one_restart', { title: '7 apps can be updated' });
    await page.getByRole('button', { name: 'Pick several' }).click();
    await page.getByRole('button', { name: 'Cedar Notes', exact: true }).click();
    await page.getByRole('button', { name: 'Update 1' }).click();
    await expect(title(page)).toHaveText('Restart the computer to finish 1 update');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(title(page)).toHaveText('6 apps can be updated');
    await page.keyboard.press('Escape');
    // The restart is the next step, so it stands in the place of the number until Endstate starts again.
    await expect(page.getByTestId('intent-manage').getByText('Restart to finish 1 update')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('manage-update-count')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
    await page.reload();
    await expect(page.getByTestId('manage-update-count')).toContainText('6 apps can be updated');
  });

  test(`says a restart that is due on the start screen at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'one_restart_seen', { title: '7 apps can be updated' });
    await page.getByRole('button', { name: 'Update 7 apps' }).click();
    await expect(title(page)).toHaveText('6 apps were updated');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(title(page)).toHaveText('Restart the computer to finish 1 update');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('intent-manage').getByText('Restart to finish 1 update')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('manage-update-count')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
    // The app still knows it when the person comes back.
    await page.getByTestId('intent-manage').click();
    await expect(page.getByText('Check again')).toBeVisible();
    await expect(title(page)).toHaveText('Restart the computer to finish 1 update');
  });
}
