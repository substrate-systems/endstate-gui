/** A fault in one screen leaves the window and the other screens, and the person gets back to the start. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { engine, installSetup, isLook, isRun, looked, openSetup, removeSetup, startButton, tick } from './test/setup-app';
import { cleanup, screen, waitFor } from './test/test-utils';

const faults = vi.hoisted(() => ({ board: false, progress: false, window: false }));

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());
vi.mock('./components/app/setup/setup-board', async (load) => {
  const real = await load<typeof import('./components/app/setup/setup-board')>();
  return { ...real, SetupBoard: (props: Parameters<typeof real.SetupBoard>[0]) => {
    if (faults.board) throw new Error('a fault in the setup');
    return real.SetupBoard(props);
  } };
});
vi.mock('./components/app/setup/setup-work', async (load) => {
  const real = await load<typeof import('./components/app/setup/setup-work')>();
  return { ...real, runWork: (run: Parameters<typeof real.runWork>[0]) => {
    if (faults.progress) throw new Error('a fault during the run');
    return real.runWork(run);
  } };
});
vi.mock('./components/layout/command-palette', async (load) => {
  const real = await load<typeof import('./components/layout/command-palette')>();
  return { ...real, CommandPalette: (props: Parameters<typeof real.CommandPalette>[0]) => {
    if (faults.window) throw new Error('a fault outside every screen');
    return real.CommandPalette(props);
  } };
});

import App from './App';
import { ScreenBoundary } from './components/app/screen-boundary';
import { whileComputerChanges } from './lib/computer-state';

/** The whole window, as `main.tsx` builds it. */
const Window = () => <ScreenBoundary><App /></ScreenBoundary>;

const NOTHING = 'Endstate changes nothing on this computer now.';
const MAY_GO_ON = 'What Endstate had started may still go on. Keep the computer on.';
const toStart = () => screen.getByRole('button', { name: 'Back to the start' });
const door = (name: RegExp) => screen.findByRole('button', { name });

beforeEach(async () => {
  // The window of the test before is gone, and so is what its last run was.
  await whileComputerChanges('apply', ['--dry-run'], async () => undefined);
  Object.assign(faults, { board: false, progress: false, window: false });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  installSetup({
    apps: ['Notes', 'Paint'].map((name) => ({ id: name.toLowerCase(), ref: `org.example.${name}`, name, driver: 'flatpak', status: 'to_install' })),
    modules: [{ id: 'apps.notes', name: 'Notes settings' }],
  });
});
afterEach(() => { cleanup(); removeSetup(); vi.restoreAllMocks(); });

it('screen-stopped: leads from a setup that broke to the start, and from there to every screen', async () => {
  faults.board = true;
  const user = await openSetup(App, { looks: false });
  expect(await screen.findByRole('heading', { name: 'This screen stopped working' })).toBeVisible();
  expect(screen.getByText(NOTHING)).toBeVisible();
  expect(engine.runs.filter(isRun)).toEqual([]);

  faults.board = false;
  await user.click(toStart());
  expect(screen.queryByText('This screen stopped working')).toBeNull();
  await user.click(await door(/Set up/));
  expect(await screen.findByRole('heading', { name: 'Set up from what?' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: /^fresh-pc/ }));
  await looked();
  expect(startButton()).toBeEnabled();
});

it('says that a run may still go on until it ends', async () => {
  const user = await openSetup(App);
  let end = () => {};
  const ends = new Promise<void>((resolve) => { end = resolve; });
  engine.pause = (command, args) => (isRun([command, ...args]) ? ends : undefined);
  faults.progress = true;
  await user.click(startButton());
  expect(await screen.findByRole('heading', { name: 'This screen stopped working' })).toBeVisible();
  expect(screen.getByText(MAY_GO_ON)).toBeVisible();
  expect(screen.queryByText(NOTHING)).toBeNull();

  engine.pause = undefined;
  end();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(NOTHING));
  expect(screen.getByRole('alert')).toHaveTextContent('The setup finished.');
  expect(engine.runs.filter(isRun)).toHaveLength(1);
  faults.progress = false;
  await user.click(toStart());
  expect(await door(/Set up/)).toBeEnabled();
});

/** The engine takes its time for these commands until `end`. */
function holdBack(isIt: (run: string[]) => boolean) {
  let end = () => {};
  const ends = new Promise<void>((resolve) => { end = resolve; });
  engine.pause = (command, args) => (isIt([command, ...args]) ? ends : undefined);
  return () => { engine.pause = undefined; end(); };
}

it.each(['board', 'window'] as const)('begins no run when the %s breaks during the last look before it', async (part) => {
  const user = await openSetup(Window);
  // With another choice than that of the last look, the press asks the engine once more.
  await tick(user, 'Paint');
  await looked();
  const looks = engine.runs.filter(isLook).length;
  const end = holdBack(isLook);
  faults[part] = true;
  await user.click(startButton());
  expect(await screen.findByRole('heading', { name: 'This screen stopped working' })).toBeVisible();
  expect(screen.getByText(NOTHING)).toBeVisible();
  await waitFor(() => expect(engine.runs.filter(isLook)).toHaveLength(looks + 1));

  faults[part] = false;
  end();
  await user.click(toStart());
  await user.click(await door(/Set up/));
  await user.click(await screen.findByRole('button', { name: /^fresh-pc/ }));
  await looked();
  expect(engine.runs.filter(isRun)).toEqual([]);
});

it('offers no start after the whole window broke until the run ends, and then names its end', async () => {
  const user = await openSetup(Window);
  const end = holdBack(isRun);
  engine.before = (command, args) => { if (isRun([command, ...args])) faults.window = true; };
  await user.click(startButton());
  expect(await screen.findByRole('heading', { name: 'This screen stopped working' })).toBeVisible();
  expect(screen.getByText(MAY_GO_ON)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Back to the start' })).toBeNull();

  Object.assign(faults, { window: false });
  engine.before = undefined;
  end();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/^This screen stopped working\s*The setup finished\./));
  await user.click(toStart());
  expect(engine.runs.filter(isRun)).toHaveLength(1);
  expect(await door(/Set up/)).toBeEnabled();
});
