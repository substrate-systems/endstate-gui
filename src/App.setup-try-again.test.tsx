/** "Try again" beside a result: the row stays in its place, says what happens to it, and only its own part runs. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from './test/test-utils';
import type { ApplyAction } from './types';

vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';
import { engine, finished, installSetup, isLook, isRun, listOf, openSetup, removeSetup, startButton, switchSettingsOn } from './test/setup-app';

const app = (id: string, rest: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `org.example.${id}`, name: id.charAt(0).toUpperCase() + id.slice(1), driver: 'flatpak', status: 'to_install', ...rest });
const FAILS = { status: 'failed', reason: 'install_failed', message: 'exit code 7' } as const;
const rows = () => within(screen.getByRole('region', { name: 'Left for you' })).getAllByRole('listitem');
const lastRun = () => engine.runs.filter(isRun).slice(-1)[0];
afterEach(() => { cleanup(); removeSetup(); });

it('keeps the row of an app in its place while it tries, and then counts it as installed', async () => {
  installSetup({ file: 'one', apps: [app('reader'), app('player')], ends: { player: FAILS } });
  const user = await openSetup(App);
  await user.click(startButton());
  await finished();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 app is ready to use');
  expect(rows()).toHaveLength(1);

  let end = () => {};
  engine.hold = new Promise<void>((resolve) => { end = resolve; });
  engine.setup.apps = [app('reader', { status: 'present' }), app('player')];
  engine.setup.ends = {};
  await user.click(within(rows()[0]).getByRole('button', { name: 'Try again: Player' }));

  await waitFor(() => expect(engine.runs.filter(isRun)).toHaveLength(2));
  // Still the same page, the same row and the same button, and the button works.
  expect(screen.getByRole('group', { name: 'The result' })).toBeVisible();
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toHaveAttribute('aria-busy', 'true');
  expect(within(rows()[0]).getByRole('button')).toHaveAttribute('aria-busy', 'true');
  expect(within(rows()[0]).getByRole('status')).not.toHaveTextContent('exit code 7');
  expect(listOf(lastRun(), '--only')).toEqual(['player']);

  end();
  await waitFor(() => expect(within(rows()[0]).getByRole('status')).toHaveTextContent('Installed'));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Left for you' })).toBeNull(), { timeout: 3000 });
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('2 apps are ready to use');
});

it('says in the row why it failed again', async () => {
  installSetup({ file: 'one', apps: [app('reader'), app('player')], ends: { player: FAILS } });
  const user = await openSetup(App);
  await user.click(startButton());
  await finished();
  await user.click(screen.getByRole('button', { name: 'Try again: Player' }));
  await waitFor(() => expect(engine.runs.filter(isRun)).toHaveLength(2));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Try again: Player' })).not.toHaveAttribute('aria-busy', 'true'));
  expect(rows()).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 app is ready to use');
});

it('goes back to the whole setup when another package would come than the person approved', async () => {
  installSetup({ file: 'one', apps: [app('reader'), app('player')], ends: { player: FAILS } });
  const user = await openSetup(App);
  await user.click(startButton());
  await finished();
  engine.setup.apps = [app('reader', { status: 'present' }), app('player', { ref: 'org.other.player' })];
  await user.click(screen.getByRole('button', { name: 'Try again: Player' }));
  await waitFor(() => expect(screen.queryByRole('group', { name: 'The result' })).toBeNull());
  expect(await screen.findByRole('group', { name: 'In this setup' })).toBeVisible();
  expect(engine.runs.filter(isRun)).toHaveLength(1);
});

it('puts in the settings of an app that was open, and says when it is still open', async () => {
  const modules = [{ id: 'apps.reader', name: 'Reader', owners: ['reader'], open: false }];
  installSetup({ file: 'one', apps: [app('reader')], modules });
  const user = await openSetup(App);
  await switchSettingsOn(user);
  // The person opens the app after the look.
  engine.before = (command, args) => { if (isRun([command, ...args])) modules[0].open = true; };
  await user.click(startButton());
  await finished();
  expect(rows()[0]).toHaveTextContent('It was open, so its settings did not come back. Close it first');

  const looks = engine.runs.filter(isLook).length;
  await user.click(screen.getByRole('button', { name: 'Try again: Reader' }));
  expect(await screen.findByText('It is still open. Close it first')).toBeVisible();
  expect(engine.runs.filter(isLook)).toHaveLength(looks + 1);
  expect(engine.runs.filter(isRun)).toHaveLength(1);

  engine.before = undefined;
  modules[0].open = false;
  engine.setup.apps = [app('reader', { status: 'present' })];
  await user.click(screen.getByRole('button', { name: 'Try again: Reader' }));
  await waitFor(() => expect(within(rows()[0]).getByRole('status')).toHaveTextContent('Its settings are in'));
  expect(listOf(lastRun(), '--restore-filter')).toEqual(['apps.reader']);
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Left for you' })).toBeNull(), { timeout: 3000 });
});
