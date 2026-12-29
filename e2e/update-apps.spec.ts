import { test, expect, type Page } from '@playwright/test';

/**
 * Updating apps from "Manage this computer", with the fake engine of `src/e2e/mock-updates.ts`.
 * Each app of a run waits until the test lets it go on.
 */

async function start(page: Page, updates: string, { slow = false, scene = 'usual', title: first = '7 apps can be updated' } = {}) {
  await page.addInitScript(({ updates, slow, scene }) => {
    Object.assign(window as any, { __ENDSTATE_E2E_MANAGE__: scene, __ENDSTATE_E2E_UPDATES__: updates, __ENDSTATE_E2E_FILES__: {}, __ENDSTATE_E2E_STEPS__: slow });
    localStorage.setItem('test:endstate-gui-settings', JSON.stringify({ scheduleManifestPath: 'C:/saves/example.zip' }));
  }, { updates, slow, scene });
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
  await expect(page.locator(':focus')).toHaveAccessibleName('Cedar Notes');
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(title(page)).toHaveText('2 apps picked');
  // The counts below the apps come first, then the button.
  const counts = page.getByRole('button', { name: /^\d+ (can be updated|changed|stay on their version|as you saved them|you update by hand|not checked)$/ });
  for (let left = await counts.count(); left >= 0; left--) await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('Update 2 apps');
  await page.keyboard.press('Enter');

  await expect(title(page)).toHaveText('Ready to update 2 apps');
  await expect(title(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('What will happen');
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('Update now');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Updating 2 apps');

  // The run goes on while the person is on the start screen, and the door says so.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('intent-manage')).toContainText('Updating 2 apps');
  await expect(page.getByTestId('manage-update-count')).toHaveCount(0);
  await step(page);
  await page.getByTestId('intent-manage').press('Enter');
  await expect(page.getByTestId('manage-run-line')).toHaveText('Updating “Harbour Chat”');
  await step(page);
  await expect(title(page)).toHaveText('2 apps updated');
  await page.getByRole('button', { name: 'Done' }).press('Enter');
  await expect(title(page)).toHaveText('5 apps can be updated');
});

for (const [width, height] of [[800, 600], [1152, 752]] as const) {
  test(`shows every part of an update at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'questions', { slow: true });
    const fits = async (name: string) => {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    await fits('Update 7 apps');
    await page.getByRole('button', { name: 'Update 7 apps' }).click();
    await expect(title(page)).toHaveText('Ready to update 7 apps');
    await fits('Update now');
    await page.getByRole('button', { name: 'Update now' }).click();
    await expect(page.getByTestId('manage-run-line')).toContainText('Updating “Cedar Notes”. Windows may ask for your yes.');
    await fits('Stop');
    for (let i = 0; i < 7; i++) {
      await step(page);
      await page.waitForTimeout(50);
    }
    await expect(title(page)).toHaveText('6 apps updated');
    await fits('Ask again');
    await fits('Done');
  });
}

test('leaves out an app without a known new version, and asks for the restart that is due', async ({ page }) => {
  await start(page, 'one_restart', { scene: 'unread_version', title: '6 apps can be updated' });
  await expect(page.getByTestId('manage-left-out')).toContainText("Endstate couldn't read the new version");
  await page.getByRole('button', { name: 'Update 6 apps' }).click();
  await expect(title(page)).toHaveText('Ready to update 6 apps');
  await page.getByRole('button', { name: 'Update now' }).click();
  await expect(title(page)).toHaveText('5 apps updated');
  await expect(page.getByText('Restart the computer to finish 1 update')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(title(page)).toHaveText('Restart the computer to finish 1 update');
  await expect(page.getByRole('button', { name: /^Update \d/ })).toHaveCount(0);
  await page.getByRole('button', { name: '1 needs a restart' }).click();
  await expect(page.locator('[data-app]:not(:disabled)')).toHaveCount(1);
});

for (const [width, height] of [[800, 600], [1152, 752]] as const) {
  const tooHigh = (page: Page) => page.locator('main').evaluate((main) => main.scrollHeight - main.clientHeight);

  for (const [scene, count] of [['unread_version', 6], ['unread_versions', 2]] as const) {
    test(`needs no scrolling for the line about the apps that are left out at ${width} by ${height} (${scene})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await start(page, 'work', { scene, title: `${count} apps can be updated` });
      await expect(page.getByTestId('manage-left-out')).toBeVisible();
      expect(await tooHigh(page)).toBeLessThanOrEqual(0);
      await page.getByRole('button', { name: 'List', exact: true }).click();
      await expect(page.getByRole('heading', { name: `Cannot be updated now, ${7 - count}` })).toBeAttached();
      expect(await tooHigh(page)).toBeLessThanOrEqual(0);
    });
  }

  test(`hides the line about an update that was cut off for good, and needs no scrolling for it at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'work', { scene: 'cut_off' });
    const line = page.getByTestId('manage-cut-off');
    await expect(line).toHaveText('The update of “Harbour Chat” was interrupted. Check that the app works. Hide');
    expect(await tooHigh(page)).toBeLessThanOrEqual(0);
    if (width > 1000) await expect(page.getByRole('button', { name: 'More below' })).toHaveCount(0);
    await line.getByRole('button', { name: 'Hide this message' }).press('Enter');
    await expect(line).toHaveCount(0);
    await expect(title(page)).toBeFocused();
    await page.reload();
    await page.getByTestId('intent-manage').click();
    await expect(title(page)).toHaveText('7 apps can be updated');
    await expect(line).toHaveCount(0);
  });

  test(`opens the names of all apps that are left out at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 'work', { scene: 'unread_versions', title: '2 apps can be updated' });
    const more = page.getByRole('button', { name: 'and 2 more' });
    // The line stands still when the frame of the apps has its height.
    await more.hover();
    await more.focus();
    await page.keyboard.press('Enter');
    const names = page.getByRole('dialog', { name: '5 apps left out' });
    await expect(names.getByRole('listitem')).toHaveCount(5);
    for (const name of await names.getByRole('listitem').all()) await expect(name).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(names).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test(`counts no update on the start screen that waits for a restart at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // The package manager offers the update again until the restart.
    await start(page, 'one_restart', { title: '7 apps can be updated' });
    await page.getByRole('button', { name: 'Pick several' }).click();
    await page.locator('[data-app]:not(:disabled)').first().click();
    await page.getByRole('button', { name: 'Update 1 app' }).click();
    await page.getByRole('button', { name: 'Update now' }).click();
    await expect(title(page)).toHaveText('Restart the computer to finish 1 update');
    await page.getByRole('button', { name: 'Done' }).click();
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
    await page.getByRole('button', { name: 'Update now' }).click();
    await expect(title(page)).toHaveText('6 apps updated');
    await page.getByRole('button', { name: 'Done' }).click();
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
