import { expect, test } from '@playwright/test';
import { installRecordedEngine } from './helpers/recorded-engine';
import { openApp, openSaveScreen, openSetupOf, runSetup, saveCapture, setupResult, showAppList } from './helpers/ui-mode';

/** Both screens in one app, with what the real engine answered: neither leaves something of itself in the other. */
test('a person saves this computer, sets it up from another save, and saves again', async ({ page }) => {
  await installRecordedEngine(page, 'windows-settings');
  await openApp(page);
  await openSaveScreen(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Save 4 apps/);
  await showAppList(page);
  await page.getByRole('checkbox', { name: 'Save Example Mail', exact: true }).click();
  await saveCapture(page);
  await expect(page.getByTestId('save-receipt-contents')).toHaveText(/^3 apps/);
  await page.getByRole('button', { name: 'Done' }).click();

  await openSetupOf(page);
  await runSetup(page);
  await expect(setupResult(page)).toBeVisible();
  // One app still needs an answer. It can wait, and the way out leads to the start.
  await page.getByRole('button', { name: 'Later' }).click();
  await expect(page.getByRole('button', { name: /^Carry on with / })).toBeVisible();

  // A new look, and nothing of the last save: the app that was left out is in it.
  await openSaveScreen(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Save 4 apps/);
  const calls = await page.evaluate(() => (window as any).__setupCalls as string[][]);
  expect(calls.filter(([command]) => command === 'capture').map((call) => call.includes('--exclude') && call[call.indexOf('--exclude') + 1])).toEqual([false, 'winget:Example.Mail', false]);
});
