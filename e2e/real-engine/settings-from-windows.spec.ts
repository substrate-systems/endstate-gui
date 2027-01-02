import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { test, expect } from './helpers/browser';
import { bridgeInvoke } from './helpers/bridge';

/** A save that the real engine made on Windows, in the real app with the real engine on Linux. */
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

test('the settings that stay come into a folder', async ({ page, request }, info) => {
  test.setTimeout(300_000);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), animations: 'disabled' });
  const profiles = await bridgeInvoke<string>(request, 'get_default_profiles_directory');
  mkdirSync(profiles, { recursive: true });
  const save = path.join(profiles, 'from-windows.endstate');
  copyFileSync(process.env.SAVE!, save);
  const before = hash(save);
  const began = Date.now();
  const look = JSON.parse(execFileSync(process.env.ENDSTATE_ENGINE_PATH!, ['extract-settings', '--from', save, '--out', path.join(homedir(), 'look'), '--dry-run', '--json'], { encoding: 'utf8' })).data;
  console.log('LOOK ALONE ms', Date.now() - began);
  console.log('ENGINE', JSON.stringify(look.programs.map((one: any) => [one.displayName, one.files, one.values])), JSON.stringify(look.restorable));

  await page.setViewportSize({ width: 1152, height: 752 });
  await page.addInitScript(() => localStorage.setItem('test:endstate-gui-settings', JSON.stringify({ dryRunEnabled: false, dryRunDefaultCorrected: true, showDetails: true })));
  await page.goto('/');
  await page.getByTestId('intent-setup').click();
  await page.getByRole('button', { name: /^from-windows/ }).first().click();
  const line = page.getByRole('button', { name: /[Ss]ettings of \d+ apps? stay in/ });
  await expect(page.getByText('The setup is ready to look at')).toBeAttached({ timeout: 90_000 });
  const ready = Date.now();
  await shot('0-look-runs');
  console.log('INSTALL WHILE IT LOOKS', await page.getByTestId('setup-flow-apply').isEnabled(), 'NUMBER THERE', await line.isVisible());
  await expect(line).toBeVisible({ timeout: 90_000 });
  console.log('PAGE TO NUMBER ms', Date.now() - ready);
  await shot('1-before');
  const text = await line.getAttribute('aria-label') ?? await line.innerText();
  console.log('LINE', text);
  await line.click();
  await shot('2-list');
  console.log('LIST', JSON.stringify(await page.getByRole('dialog').getByRole('listitem').allInnerTexts()));
  await page.getByRole('button', { name: 'Put them in a folder' }).click();
  const question = page.getByRole('dialog', { name: 'Put these settings in a folder?' });
  await expect(question).toBeVisible();
  await shot('3-question');
  await question.getByRole('button', { name: 'Put them in a folder' }).click();
  await expect(page.getByRole('button', { name: 'Open the folder' })).toBeVisible({ timeout: 60_000 });
  await shot('4-folder');
  const folder = path.join(homedir(), 'Settings from from-windows');
  const names = readdirSync(folder, { recursive: true }).map(String);
  console.log('FOLDER', JSON.stringify(names));
  expect(names).toContain('READ ME.txt');
  const script = names.find((name) => path.basename(name).startsWith('example.ahk'))!;
  expect(readFileSync(path.join(folder, script), 'utf8')).toContain('An example');
  for (const program of look.programs) expect(names).toContain(program.folder);
  await page.keyboard.press('Escape');
  // The number is the same one after the write.
  expect(await line.getAttribute('aria-label') ?? await line.innerText()).toBe(text);

  const bring = page.getByRole('switch', { name: /Bring back/ });
  if (await bring.count()) await bring.click();
  const go = page.getByTestId('setup-flow-apply');
  await expect(go).toBeVisible();
  await page.waitForTimeout(15_000);
  await shot('5-settings-on');
  console.log('GO', await go.innerText(), await go.isEnabled());
  if (await go.isEnabled()) {
    await go.click();
    await page.waitForTimeout(3000);
    await shot('6-started');
    await expect(page.getByRole('group', { name: 'The result' })).toBeVisible({ timeout: 120_000 });
    const kept = page.getByRole('button', { name: /Keep this save: settings of \d+ apps? stay in it/ });
    await expect(kept).toBeVisible({ timeout: 60_000 });
    await shot('7-after');
    await kept.click();
    await shot('8-list-after');
    console.log('AFTER', JSON.stringify(await page.getByRole('dialog').getByRole('listitem').allInnerTexts()));
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'About from-windows' }).click();
  await page.getByRole('button', { name: 'Delete it' }).click();
  const gone = page.getByRole('dialog', { name: /^Delete / });
  await expect(gone).toContainText('This save can be the only copy of settings that are not on this computer.');
  await shot('9-delete');
  console.log('DELETE', await gone.innerText());
  expect(hash(save)).toBe(before);
});
