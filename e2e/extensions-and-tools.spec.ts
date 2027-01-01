import { expect, test, type Page } from '@playwright/test';
import type { AdditionRow, EndstateCapabilitiesData } from '../src/types';
import type { Answer, FakeSetup } from '../src/test/fake-setup-engine';
import { capabilitiesOf } from '../src/test/fake-setup-engine';
import type { Computer } from '../src/test/save-engine/stand-in';
import { installStandInEngine } from './helpers/stand-in-engine';
import { installButton, openApp, openSaveScreen, openSetupOf, runSetup, saveCapture } from './helpers/ui-mode';

const EXTENSION = { kind: 'vscode', name: 'example.reader', version: '1.2.0', source: 'vscode', app: 'apps.example-editor' };
const TOOL = { kind: 'npm', name: 'example-lint', version: '3.0.1', source: 'npm' };
const LEFT_OUT = { kind: 'cargo', name: 'example-grep', version: '0.4.0', source: 'crates.io' };
const FROM_ELSEWHERE = { kind: 'npm', name: 'example-inside', version: '1.0.0' };

const COMPUTER: Computer = {
  system: 'linux', settings: { 'example-editor': 'there' }, flatpak: [['org.example.Editor', 'Example Editor']], additions: [EXTENSION, TOOL, LEFT_OUT, FROM_ELSEWHERE],
};
const ready = (row: Omit<AdditionRow, 'status'>, more: Partial<AdditionRow> = {}): AdditionRow => ({ ...row, shop: row.source, status: 'can_install', ...more });
const SETUP: FakeSetup = {
  apps: [{ id: 'example-editor', name: 'Example Editor', driver: 'flatpak', ref: 'org.example.Editor', version: '1.0', status: 'to_install', reason: 'missing' }],
  additions: [
    ready(EXTENSION, { afterApp: 'example-editor' }), ready(TOOL), ready(LEFT_OUT),
    { ...FROM_ELSEWHERE, status: 'by_hand', reason: 'other_source', command: 'npm install --global example-inside@1.0.0' },
  ],
  warnings: [
    { code: 'additions_shop_asked', message: 'The public shops were asked for names.' },
    { code: 'additions_are_programs', message: 'They are programs of their makers.' },
  ],
};

/** The app with an engine that knows extensions and tools. It undoes what the last run added. */
async function open(page: Page, { knows = true } = {}): Promise<string[][]> {
  const said = capabilitiesOf({ os: 'linux' });
  const undo = { rollback: { supported: true, flags: ['--dry-run', '--run-id', '--enable-restore', '--confirm'] }, generations: { supported: true }, revert: { supported: true, flags: ['--dry-run'] } };
  const capabilities = { ...said, commands: { ...said.commands, ...undo }, features: { ...said.features, ...(knows ? { additions: true } : {}) } } as EndstateCapabilitiesData;
  const calls = await installStandInEngine(page, () => ({ computer: COMPUTER, setup: SETUP, capabilities }), {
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

test('extensions and tools are in the save, come with the setup without the one that is left out, and leave with the undo', async ({ page }) => {
  const calls = await open(page);

  await openSaveScreen(page);
  await saveCapture(page);
  await expect(page.getByTestId('save-receipt-contents')).toHaveText(/and 4 extensions and tools/);
  await page.getByRole('button', { name: 'Done' }).click();

  await openSetupOf(page);
  await expect(page.getByRole('switch', { name: 'Install 3 extensions and tools' })).toBeChecked();
  await page.getByRole('button', { name: /^See the extensions and tools/ }).click();
  const list = page.getByRole('dialog');
  await expect(list).toContainText('can do whatever you can do on this computer');
  await expect(list).toContainText('asked the public shops of npm and Python');
  await list.getByRole('checkbox', { name: 'example-grep' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('switch', { name: 'Install 2 extensions and tools' })).toBeChecked();

  await runSetup(page);
  const [run] = runs(calls);
  expect(run[run.indexOf('--install-added') + 1]).toBe('vscode:example.reader,npm:example-lint');
  // No look asks for an installation.
  expect(calls.filter((call) => call.includes('--install-added'))).toHaveLength(1);
  await expect(page.getByText('2 extensions and tools installed', { exact: true })).toBeVisible();
  const left = page.getByRole('region', { name: 'Left for you' });
  await expect(left).toContainText('1 tool');
  await expect(left).toContainText('from where you had it');
  await expect(left).not.toContainText('example-grep');

  await page.getByRole('button', { name: 'Undo this setup' }).click();
  await expect(page.getByText('2 extensions and tools', { exact: true })).toBeVisible();
  await page.getByTestId('step-buttons').getByRole('button', { name: /^Undo/ }).click();
  await expect(page.getByRole('heading', { name: 'Back to how it was' })).toBeVisible();
  expect(calls.filter(([command, ...args]) => command === 'rollback' && args.includes('--confirm'))).toHaveLength(1);
});

test('the switch turned off installs none of them', async ({ page }) => {
  const calls = await open(page);
  await openSetupOf(page);
  await page.getByRole('switch', { name: 'Install 3 extensions and tools' }).click();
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
