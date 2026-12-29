/** The person can leave a look, which changes nothing. Its answer comes all the same, and nobody waits for it. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { engine, installSetup, isLook, looked, openSetup, PROFILE, removeSetup, isRun, startButton, switchSettingsOn, tick, ticks } from './test/setup-app';
import { UNDO_LABEL } from './lib/undo-copy';
import { isTickOf } from './test/setup-flow';
import { cleanup, screen, waitFor, within } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const OTHER = '/test/profiles/studio.jsonc';
const save = (name: RegExp) => screen.queryByRole('button', { name });
const back = () => screen.getByTestId('setup-flow-back');

beforeEach(() => installSetup({
  apps: ['Notes', 'Paint'].map((name) => ({ id: name.toLowerCase(), ref: `org.example.${name}`, name, driver: 'flatpak', status: 'to_install' })), modules: [{ id: 'apps.notes', name: 'Notes', owners: ['notes'] }],
}, { files: [PROFILE, OTHER] }));
afterEach(() => { cleanup(); removeSetup(); vi.unstubAllGlobals(); });

/** The next look takes its time. */
function slowLook() {
  let end = () => {};
  const ends = new Promise<void>((resolve) => { end = resolve; });
  engine.pause = (command, args) => (isLook([command, ...args]) ? ends : undefined);
  return () => { engine.pause = undefined; end(); };
}

it.each(['the first look', 'a look after a choice'])('goes back during %s, and shows nothing of its answer', async (which) => {
  const isFirst = which === 'the first look';
  let end = isFirst ? slowLook() : () => {};
  const user = await openSetup(App, { looks: !isFirst });
  if (!isFirst) {
    end = slowLook();
    await user.click(screen.getByRole('switch', { name: 'Bring the settings' }));
  }
  await waitFor(() => expect(engine.runs.filter(isLook)).toHaveLength(isFirst ? 1 : 2));
  expect(back()).toBeEnabled();
  await user.click(back());

  // The engine does one thing at a time, so the next look waits. The person does not.
  expect(await screen.findByText('Endstate still ends the last look. You can already choose the next save.')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Set up from what?' })).toBeVisible();
  await user.click(save(/^studio/)!);
  expect(await screen.findByText('Endstate still ends the last look')).toBeVisible();
  expect(engine.runs.filter(isLook)).toHaveLength(isFirst ? 1 : 2);
  end();
  await looked();
  expect(screen.queryByText(/still ends the last look/)).toBeNull();
  expect(engine.runs[engine.runs.length - 1]).toContain(OTHER);
});

it('ends the look when the person deletes the save, before the file goes', async () => {
  const end = slowLook();
  const user = await openSetup(App, { looks: false });
  await user.click(await screen.findByRole('button', { name: 'About this save' }));
  await user.click(await screen.findByRole('button', { name: 'Delete it' }));
  await user.click(within(await screen.findByTestId('delete-profile-modal')).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByRole('heading', { name: 'Set up from what?' })).toBeVisible();
  expect(await screen.findByText(/still ends the last look/)).toBeVisible();
  await user.click(save(/^studio/)!);
  end();
  await looked();
  expect(engine.runs[engine.runs.length - 1]).toContain(OTHER);
});

it('keeps what the save is on the screen when the look ends behind it', async () => {
  const end = slowLook();
  const user = await openSetup(App, { looks: false });
  await user.click(await screen.findByRole('button', { name: 'About this save' }));
  expect(screen.getByRole('dialog')).toBeVisible();
  end();
  await screen.findByText('The setup is ready to look at');
  await waitFor(() => expect(document.querySelector('[data-testid=setup-flow-apply]')).not.toBeNull());
  expect(screen.getByRole('dialog')).toBeVisible();
  // The way out leads to the button of the page that came.
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.getByRole('button', { name: 'About this save' })).toHaveFocus());
});

it('starts no run when the person goes back during the look before it', async () => {
  const user = await openSetup(App);
  // A run with other lists than the look on screen begins with a look of its own.
  await tick(user, 'Paint');
  const end = slowLook();
  await user.click(startButton());
  await waitFor(() => expect(engine.runs.filter(isLook)).toHaveLength(2));
  await user.click(back());
  expect(await screen.findByText(/still ends the last look/)).toBeVisible();
  end();

  await waitFor(() => expect(screen.queryByText(/still ends the last look/)).toBeNull());
  await new Promise((next) => { setTimeout(next, 50); });
  expect(engine.runs.filter(isRun)).toEqual([]);
  expect(screen.getByRole('heading', { name: 'Set up from what?' })).toBeVisible();
});

/** Another run of Endstate has the package managers, and this one tells it until the test lets it go on. */
function waitsBehindAnother(isIt: (run: readonly string[]) => boolean) {
  engine.alterEvents = (command, args, events) => (isIt([command, ...args]) ? [
    { event: 'phase', phase: 'plan' },
    { event: 'waiting', for: 'package-managers', since: '2026-07-19T00:00:00Z', items: [{ id: 'Example.Paint', driver: 'winget' }] },
  ] : events);
}
const WAITS = /^Waiting for the update of “Example\.Paint”, running since /;

it('says what a look waits for, the first one and one after a choice', async () => {
  let end = slowLook();
  waitsBehindAnother(isLook);
  const user = await openSetup(App, { looks: false });
  expect(await screen.findByText(WAITS)).toBeVisible();
  end();
  await looked();
  expect(screen.queryByText(WAITS)).toBeNull();

  end = slowLook();
  await user.click(screen.getByRole('switch', { name: 'Bring the settings' }));
  expect(await screen.findByText(WAITS)).toBeVisible();
  end();
  await looked();
  expect(screen.queryByText(WAITS)).toBeNull();
});

it('says what the setup waits for, until the engine tells the next thing', async () => {
  const user = await openSetup(App);
  let start = () => {};
  engine.hold = new Promise<void>((resolve) => { start = resolve; });
  let end = () => {};
  const ends = new Promise<void>((resolve) => { end = resolve; });
  engine.pause = (command, args) => (isRun([command, ...args]) ? ends : undefined);
  engine.later = [{ event: 'item', id: 'org.example.Notes', name: 'Notes', driver: 'flatpak', status: 'installing' }];
  waitsBehindAnother(isRun);
  await user.click(startButton());
  expect(await screen.findByText(WAITS)).toBeVisible();
  start();
  await waitFor(() => expect(screen.queryByText(WAITS)).toBeNull());
  end();
});

it('closes the buttons that start the engine afresh while a setup runs', async () => {
  const user = await openSetup(App);
  let start = () => {};
  engine.hold = new Promise<void>((resolve) => { start = resolve; });
  await user.click(startButton());
  await waitFor(() => expect(engine.runs.some(isRun)).toBe(true));

  await user.keyboard('{Control>}k{/Control}');
  const palette = await screen.findByRole('dialog');
  expect(within(palette).queryByText(UNDO_LABEL), 'a command that does nothing now').toBeNull();
  await user.keyboard('{Escape}');

  vi.stubGlobal('__APP_VERSION__', '1.0.0');
  // Nothing on the screen leads away from a run. The list of commands does.
  expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();
  await user.keyboard('{Control>}k{/Control}');
  await user.click(within(await screen.findByRole('dialog')).getByText('Go to Settings'));
  const buttons = () => ['Reload Engine', 'Reset to Defaults'].map((name) => screen.getByRole<HTMLButtonElement>('button', { name }).disabled);
  await waitFor(() => expect(buttons()).toEqual([true, true]));
  // Save has the same line, on a page that is not in view.
  const lines = screen.getAllByText('Another run has to finish first');
  expect(lines[lines.length - 1]).toBeVisible();
  start();
  await waitFor(() => expect(buttons()).toEqual([false, false]));
});

it('keeps the choices when an undo from the list of commands changed nothing', async () => {
  const user = await openSetup(App);
  await switchSettingsOn(user);
  await tick(user, 'Paint');
  expect(await ticks(user, 'Notes', 'Paint')).toEqual(['on', 'off']);

  await user.keyboard('{Control>}k{/Control}');
  await user.click(within(await screen.findByRole('dialog')).getByText(UNDO_LABEL));
  await waitFor(() => expect(screen.queryByRole('checkbox', { name: isTickOf('Paint') })).toBeNull());
  await user.click(back());
  await looked();
  expect(await ticks(user, 'Notes', 'Paint')).toEqual(['on', 'off']);
  expect(screen.getByRole('switch', { name: 'Bring the settings' })).toBeChecked();
});

it('home-waiting: leads back from the first screen to a setup that ran, until the person ends it', async () => {
  const user = await openSetup(App);
  await user.click(startButton());
  const done = await screen.findByRole('button', { name: 'Done' });
  const title = screen.getByRole('heading', { level: 1 }).textContent;

  await user.click(back());
  // Nothing of it waits for a choice, so there is nothing to carry on with.
  const door = await screen.findByRole('button', { name: 'Set up this computer Results ready' });
  expect(screen.queryByTestId('carry-on')).toBeNull();
  await user.click(door);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title!);

  await user.click(done);
  expect(await screen.findByRole('button', { name: 'Set up this computer' })).toBeVisible();
  await user.click(screen.getByTestId('intent-setup'));
  expect(await screen.findByRole('heading', { name: 'Set up from what?' })).toBeVisible();
});
