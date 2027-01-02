import { expect, test, type Page } from '@playwright/test';
import type { AdditionRow, EndstateCapabilitiesData } from '../src/types';
import type { Answer, FakeSetup } from '../src/test/fake-setup-engine';
import { capabilitiesOf } from '../src/test/fake-setup-engine';
import type { Computer } from '../src/test/save-engine/stand-in';
import { installStandInEngine } from './helpers/stand-in-engine';
import { installButton, openApp, openSaveScreen, openSetupOf, runSetup, saveCapture } from './helpers/ui-mode';

const EXTENSION = { kind: 'vscode', name: 'example.reader', version: '1.2.0', source: 'vscode', app: 'apps.example-editor' };
const TOOL = { kind: 'npm', name: 'example-lint', version: '3.0.1', source: 'npm' };
const LEFT_OUT = { kind: 'uv', name: 'example-grep', version: '0.4.0', source: 'pypi' };
const NOT_THERE = { kind: 'pipx', name: 'example-notes', version: '2.0.0', source: 'pypi' };
const FROM_ELSEWHERE = { kind: 'npm', name: 'example-inside', version: '1.0.0' };

const COMPUTER: Computer = {
  system: 'linux', settings: { 'example-editor': 'there' }, flatpak: [['org.example.Editor', 'Example Editor']], additions: [EXTENSION, TOOL, LEFT_OUT, NOT_THERE, FROM_ELSEWHERE],
};
const ready = (row: Omit<AdditionRow, 'status'>, more: Partial<AdditionRow> = {}): AdditionRow => ({ ...row, shop: row.source, status: 'can_install', ...more });
/** The engine gives no name to a shop before a run asks for it. */
const asks: Partial<AdditionRow> = { reason: 'shop_not_asked', message: 'Endstate asks the public shop about it only when you install it.' };
const SETUP: FakeSetup = {
  apps: [{ id: 'example-editor', name: 'Example Editor', driver: 'flatpak', ref: 'org.example.Editor', version: '1.0', status: 'to_install', reason: 'missing' }],
  additions: [
    ready(EXTENSION, { afterApp: 'example-editor' }), ready(TOOL, asks), ready(LEFT_OUT, asks), ready(NOT_THERE, asks),
    { ...FROM_ELSEWHERE, status: 'by_hand', reason: 'other_source', command: 'npm install --global example-inside@1.0.0' },
  ],
  additionEnds: { 'pipx:example-notes': { status: 'by_hand', reason: 'not_confirmed' } },
  warnings: [{ code: 'additions_are_programs', message: 'They are programs of their makers.' }],
};

/** The app with an engine that knows extensions and tools. It undoes what the last run added. */
async function open(page: Page, { knows = true, setup = SETUP } = {}): Promise<string[][]> {
  const said = capabilitiesOf({ os: 'linux' });
  const undo = { rollback: { supported: true, flags: ['--dry-run', '--run-id', '--enable-restore', '--confirm'] }, generations: { supported: true }, revert: { supported: true, flags: ['--dry-run'] } };
  const capabilities = { ...said, commands: { ...said.commands, ...undo }, features: { ...said.features, ...(knows ? { additions: true } : {}) } } as EndstateCapabilitiesData;
  const calls = await installStandInEngine(page, () => ({ computer: COMPUTER, setup, capabilities }), {
    also: ({ command, args }) => {
      const dryRun = args.includes('--dry-run');
      const status = dryRun ? 'planned' : 'removed';
      if (command === 'generations') return { generations: [{ runId: 'setup-run', number: 1, backend: 'flatpak', addedRefs: ['org.example.Editor'] }] } as Answer['data'];
      if (command === 'revert') return { dryRun, results: [], revertedRestoreRunId: null, revertCount: 0, skipCount: 0, failCount: 0 };
      if (command === 'rollback') return { dryRun, removedRefs: ['org.example.Editor'], settings: [], additions: [EXTENSION, TOOL].map(({ kind, name, version }) => ({ kind, name, version, status })) };
      return undefined;
    },
  });
  await openApp(page);
  return calls;
}

const runs = (calls: string[][]) => calls.filter(([command, ...args]) => command === 'apply' && !args.includes('--dry-run'));

test('extensions and tools are in the save, come with the setup once the person takes them, and leave with the undo', async ({ page }) => {
  const calls = await open(page);

  await openSaveScreen(page);
  await saveCapture(page);
  await expect(page.getByTestId('save-receipt-contents')).toHaveText(/and 5 extensions and tools/);
  await page.getByRole('button', { name: 'Done' }).click();

  await openSetupOf(page);
  await expect(page.getByRole('switch', { name: 'Install 1 extension' })).toBeChecked();
  await expect(page.getByText('3 tools stay off until you choose them')).toBeVisible();
  await page.getByRole('button', { name: /^See the extensions and tools/ }).click();
  const list = page.getByRole('dialog');
  await expect(list).toContainText('can do whatever you can do on this computer');
  const tools = list.getByRole('group', { name: '3 tools' });
  await expect(tools).toContainText('Their names go to the public shop (npm or PyPI), and one of them can be private.');
  for (const name of ['example-lint', 'example-grep', 'example-notes']) await expect(tools.getByRole('checkbox', { name })).not.toBeChecked();
  await tools.getByRole('button', { name: /^Tick all/ }).click();
  for (const name of ['example-lint', 'example-grep', 'example-notes']) await expect(tools.getByRole('checkbox', { name })).toBeChecked();
  await tools.getByRole('checkbox', { name: 'example-grep' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('switch', { name: 'Install 3 extensions and tools' })).toBeChecked();

  await runSetup(page);
  const [run] = runs(calls);
  expect(run[run.indexOf('--install-added') + 1]).toBe('vscode:example.reader,npm:example-lint,pipx:example-notes');
  // No look gives the engine a name, also none after the ticks.
  expect(calls.filter((call) => call.includes('--install-added'))).toHaveLength(1);
  await expect(page.getByText('2 extensions and tools installed', { exact: true })).toBeVisible();
  const left = page.getByRole('region', { name: 'Left for you' });
  await expect(left).toContainText('The public shop does not have it in the saved version');
  await expect(left).toContainText('can’t tell that it came from the public shop');
  await expect(left).not.toContainText('example-grep');
  await page.getByRole('button', { name: /example-grep.* stayed off/ }).click();
  await expect(page.getByRole('dialog')).toContainText('example-grep');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Undo this setup' }).click();
  await expect(page.getByText('2 extensions and tools', { exact: true })).toBeVisible();
  await page.getByTestId('step-buttons').getByRole('button', { name: /^Undo/ }).click();
  await expect(page.getByRole('heading', { name: 'Back to how it was' })).toBeVisible();
  expect(calls.filter(([command, ...args]) => command === 'rollback' && args.includes('--confirm'))).toHaveLength(1);
});

test('the list stays open, with the focus in it, when the first tick gives its line a switch', async ({ page }) => {
  await open(page, { setup: { ...SETUP, additions: [TOOL, LEFT_OUT, NOT_THERE].map((tool) => ready(tool, asks)) } });
  await openSetupOf(page);
  await page.getByRole('button', { name: 'See them: 3 tools stay off until you choose them' }).click();
  const list = page.getByRole('dialog');
  const first = list.getByRole('checkbox', { name: 'example-lint' });
  await first.click();
  await expect(first).toBeChecked();
  await expect(first).toBeFocused();
  await list.getByRole('button', { name: /^Tick all/ }).click();
  await expect(list.getByRole('checkbox', { name: 'example-grep' })).toBeChecked();
  expect(await list.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^See the tools/ })).toBeFocused();
  await expect(page.getByRole('switch', { name: 'Install 3 tools' })).toBeChecked();
});

test('without a tick of the person, a run names no tool', async ({ page }) => {
  const calls = await open(page);
  await openSetupOf(page);
  await expect(page.getByRole('switch', { name: 'Install 1 extension' })).toBeChecked();
  await runSetup(page);
  const [run] = runs(calls);
  expect(run[run.indexOf('--install-added') + 1]).toBe('vscode:example.reader');
  expect(calls.flat().filter((arg) => /example-(lint|grep|notes)/.test(arg))).toEqual([]);
});

test('the switch turned off installs none of them', async ({ page }) => {
  const calls = await open(page);
  await openSetupOf(page);
  await page.getByRole('switch', { name: 'Install 1 extension' }).click();
  await runSetup(page);
  expect(runs(calls)[0]).not.toContain('--install-added');
});

test('with an engine that does not know them, nothing of them shows', async ({ page }) => {
  const calls = await open(page, { knows: false });
  await openSetupOf(page);
  await expect(installButton(page)).toBeVisible();
  await expect(page.getByText(/extensions and tools/)).toHaveCount(0);
  await runSetup(page);
  expect(runs(calls)[0]).not.toContain('--install-added');
});
