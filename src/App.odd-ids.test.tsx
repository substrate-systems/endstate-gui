/** The whole window stays, whatever an ID, a word or a key of an answer is called. Some of them are names that every object has. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { engine, finished, installSetup, inSettings, isRun, listOf, looked, openSetup, removeSetup, showList, startButton, switchSettingsOn, tick } from './test/setup-app';
import { cleanup, screen, within } from './test/test-utils';
import { moduleName } from './lib/module-names';
import type { ApplyAction } from './types';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const IDS = ['constructor', 'toString', 'valueOf', 'hasOwnProperty'];
const app = (id: string, rest: Partial<ApplyAction> = {}): ApplyAction =>
  ({ id, ref: id, driver: 'winget', name: `App ${id}`, status: 'to_install', ...rest });

/** Every part of the app is still there, and no text shows what an object has beside its own keys. */
function stands() {
  expect(document.body.textContent).toMatch(/\S/);
  expect(screen.queryByText('This screen stopped working')).toBeNull();
  expect(document.body.textContent).not.toMatch(/native code|\[object|function /);
}

describe('a setup with IDs that every object has', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { cleanup(); removeSetup(); vi.restoreAllMocks(); });

  it('shows every page from the choice to the result', async () => {
    installSetup({ apps: IDS.map((id) => app(id)), modules: IDS.map((id) => ({ id: `apps.${id}`, owners: [id] })) });
    const user = await openSetup(App);
    stands();
    await showList(user);
    for (const id of IDS) expect(screen.getAllByText(`App ${id}`).length).toBeGreaterThan(0);
    await switchSettingsOn(user);
    await inSettings(user, (dialog) => {
      for (const id of IDS) expect(within(dialog).getByRole('checkbox', { name: moduleName(`apps.${id}`) })).toBeChecked();
      stands();
    });
    await tick(user, 'App toString');
    await looked();
    stands();
    await user.click(startButton());
    await finished();
    stands();
    // The list names the settings that come too.
    const kept = IDS.filter((id) => id !== 'toString');
    expect(listOf(engine.runs.filter(isRun).pop(), '--only')).toEqual([...kept, ...kept.map((id) => `apps.${id}`)]);
  });

  it.each(IDS)('shows an app whose state and reason are the word "%s"', async (word) => {
    installSetup({ apps: [app('notes', { status: word, reason: word } as Partial<ApplyAction>), app('mail')] });
    await openSetup(App);
    stands();
    expect(screen.getAllByText('App notes').length).toBeGreaterThan(0);
  });
});
