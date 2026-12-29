/** Two settings of a setup can write to the same place. The engine then writes neither, and the screen says so before the run. */
import { afterEach, expect, it, vi } from 'vitest';
import { engine, finished, inSettings, installSetup, isLook, isRun, listOf, openSetup, removeSetup, settingsTicks, startButton, switchSettingsOn, tick, tickSettings } from './test/setup-app';
import { cleanup, screen, waitFor, within } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const NEITHER = /Notes and Paint write to the same place, so neither comes along\. Leave one out/;
/** What the box of the settings says. */
const box = () => screen.getByRole('switch', { name: /^Bring back / }).closest('label')!;
const install = (rest = {}) => installSetup({
  apps: ['Notes', 'Paint'].map((name) => ({ id: name.toLowerCase(), ref: `org.example.${name}`, name, driver: 'flatpak', status: 'to_install' })),
  modules: [{ id: 'apps.notes', name: 'Notes', owners: ['notes'], collides: 'apps.paint' }, { id: 'apps.paint', name: 'Paint', owners: ['paint'] }],
}, rest);
afterEach(() => { cleanup(); removeSetup(); });

it('promises neither of two settings that write to the same place, and names them', async () => {
  install();
  const user = await openSetup(App);
  await switchSettingsOn(user);

  expect(box()).toHaveTextContent('No settings come along');
  expect(screen.getByText(NEITHER)).toBeVisible();
  expect(screen.getByRole('heading', { name: '2 apps are ready to install' })).toBeVisible();
  // Both keep their box, because leaving one out is the way on.
  expect(await settingsTicks(user, 'Notes', 'Paint')).toEqual(['on', 'on']);
  await inSettings(user, (dialog) => {
    expect(within(dialog).getByText('Paint writes to the same place. Leave one out, or neither comes along.')).toBeVisible();
    expect(within(dialog).getByText('Notes writes to the same place. Leave one out, or neither comes along.')).toBeVisible();
  });
  await user.click(screen.getByRole('button', { name: /^Notes, ready/ }));
  expect(within(await screen.findByRole('dialog')).getByText(/Other settings here write to the same place\. Leave one of them out/)).toBeVisible();
});

it('brings the other one as soon as one is left out, and the run does the same', async () => {
  install();
  const user = await openSetup(App);
  await switchSettingsOn(user);
  await tickSettings(user, 'Paint');

  await waitFor(() => expect(box()).toHaveTextContent('Bring back the settings of 1 app'));
  expect(screen.queryByText(NEITHER)).toBeNull();
  await user.click(startButton());
  await finished();
  expect(listOf(engine.runs.find(isRun), '--restore-filter')).toEqual(['apps.notes']);
  // The screen had it right, so no press was lost on a second look at it.
  expect(screen.queryByText(/Some settings did not come back/)).toBeNull();
});

it('looks again when a tick brings an app whose settings write to the place of others', async () => {
  install();
  const user = await openSetup(App);
  await tick(user, 'Paint');
  await switchSettingsOn(user);
  expect(box()).toHaveTextContent('Bring back the settings of 1 app');
  const looks = engine.runs.filter(isLook).length;
  await tick(user, 'Paint');

  expect(await screen.findByText(NEITHER)).toBeVisible();
  expect(box()).toHaveTextContent('No settings come along');
  expect(engine.runs.filter(isLook)).toHaveLength(looks + 1);
});

it('says that the setup itself writes there when no other settings do', async () => {
  install({ alter: (command: string, _args: string[], data: Record<string, unknown> | undefined) => (command !== 'apply' ? data : {
    ...data, configResolutions: (data?.configResolutions as Array<{ moduleId: string }>).map((row) => ({ ...row, ...(row.moduleId === 'apps.notes' ? { status: 'failed', reason: 'target_collision' } : { status: 'planned', reason: undefined }) })),
  }) });
  const user = await openSetup(App);
  await switchSettingsOn(user);

  expect(box()).toHaveTextContent('Bring back the settings of 1 app');
  expect(screen.getByText(/The settings of Notes stay as they are, because this setup writes to the same place itself\./)).toBeVisible();
});
