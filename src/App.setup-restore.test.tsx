/** The arguments that the app gives the engine for a restore, from the setup screen. */
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { capabilitiesOf, hashOf, type FakeSetup } from './test/fake-setup-engine';
import {
  PROFILE, engine, finished, inOwn, installSetup, isRun, openSetup, ownSwitch, removeSetup, startButton, switchSettingsOn, tick, type User,
} from './test/setup-app';
import { cleanup, screen, within, userEvent } from './test/test-utils';
import { setupStays } from './lib/setup-history-words';
import { changedNothing, readSetups, takesBack } from './lib/setups-done';
import type { StreamingOptions } from './streaming-runner';
import type { RestoreEntryRow } from './types';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const OF_AN_APP: RestoreEntryRow = { type: 'copy', target: '/home/user/.config/demo/a.json', source: './configs/demo/a.json' };
const OWN: RestoreEntryRow = { type: 'copy', target: '/home/user/.demorc', source: './demorc' };
const appRow = (id: string) => ({ id, ref: `org.example.${id}`, driver: 'flatpak', status: 'to_install' });
const setupOf = (rest: Partial<FakeSetup> = {}): FakeSetup => ({
  apps: [appRow('browser')], modules: [{ id: 'apps.demo', name: 'Demo settings', owners: ['browser'], entries: [OF_AN_APP] }], own: [OWN], ...rest,
});

const PLAN = ['plan', '--profile', PROFILE];
/** A look and a run of the setup that the look was at. */
const look = () => ['apply', '--profile', PROFILE, '--dry-run', '--show-left-out', '--expect-manifest-hash', hashOf(engine.setup)];
const run = () => ['apply', '--profile', PROFILE, '--expect-manifest-hash', hashOf(engine.setup)];
/** The lists of a run of the whole setup with its settings, without what it does itself. */
const LISTS = ['--restore-filter', 'apps.demo', '--only', 'browser,apps.demo'];
const placesSwitch = () => screen.getByRole('switch', { name: 'Check the places of the setup' });
const lastRun = () => engine.runs[engine.runs.length - 1];
const startsWith = 'Install 1 app';

async function apply(user: User) {
  await user.click(screen.getByRole('button', { name: startsWith }));
  await finished();
}

async function applyAndVerify(user: User) {
  await apply(user);
  await user.click(await screen.findByRole('button', { name: 'Check it' }));
  await screen.findByText(/checks? passed$/);
}

describe('App restore arguments', () => {
  beforeEach(() => installSetup(setupOf()));
  afterEach(removeSetup);

  it('asks what the setup does first, and restores only what the person chose, in a preview too', async () => {
    const user = await openSetup(App);
    await switchSettingsOn(user);
    expect(engine.runs).toEqual([PLAN, look(), [...look(), '--enable-restore', ...LISTS]]);

    await user.click(ownSwitch());
    await apply(user);
    const parts = ['--enable-restore', '--restore-filter', 'apps.demo,_manifest', '--only', 'browser,apps.demo'];
    expect(engine.runs.slice(3)).toEqual([[...look(), ...parts], [...run(), ...parts]]);
  });

  it('does not say that there is no undo when the engine ended while it wrote settings', async () => {
    const files = new Map<string, string>();
    const { invoke } = (window as unknown as { __TAURI__: { core: { invoke: Mock<(command: string, args?: Record<string, string>) => Promise<unknown>> } } }).__TAURI__.core;
    const before = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, args) => {
      if (command === 'write_text_file') files.set(args!.path, args!.content);
      if (command !== 'list_saved_runs') return before(command, args);
      const runs = [...files].filter(([path]) => path.endsWith(args!.summaryFile)).map(([path, content]) => ({ runId: path.split('/').slice(-2)[0], summary: JSON.parse(content) }));
      return { runs, total: runs.length };
    });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    window.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateStreaming: (async (_settings: unknown, _command: string, _args: string[], _onEvent: unknown, options?: StreamingOptions) => {
        // The last thing that it says. Its end has no answer.
        options?.onNdjsonEvent?.({ version: 1, runId: 'setup-run', timestamp: '2026-07-19T00:00:00Z', event: 'restore-item', id: 'a', module: 'apps.demo', restorer: 'copy', source: OF_AN_APP.source!, target: OF_AN_APP.target!, status: 'restoring', reason: null, backupPath: null, targetExisted: true });
        return { success: false, exitCode: 1, stdout: '', stderr: '', ndjsonEvents: [] };
      }) as never,
    };
    await user.click(screen.getByRole('button', { name: startsWith }));
    await vi.waitFor(async () => expect(await readSetups('/test/profiles')).toHaveLength(1));
    const [setup] = await readSetups('/test/profiles');
    expect(setup).toMatchObject({ restored: undefined, unfinished: true, apps: [] });
    expect(changedNothing(setup)).toBe(false);
    for (const canRemoveApps of [true, false]) {
      const line = setupStays({ ...setup, saveIsThere: true }, takesBack(setup, canRemoveApps), !canRemoveApps);
      expect(line).toBe('Open the save again to bring the rest. What is here is left alone. Some settings may have come back already. “Undo changes”, on the page with your saves, shows what can go back');
    }
  });

  it('takes the word for the files of the setup from the engine', async () => {
    engine.capabilities = capabilitiesOf({ features: { restoreFilter: { manifestEntries: '_another' } } });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    await user.click(ownSwitch());
    await user.click(screen.getByRole('button', { name: startsWith }));
    await vi.waitFor(() => expect(lastRun()).toContain('apps.demo,_another'));
  });

  it('names the apps and the parts in each command, also when all of them are ticked', async () => {
    engine.setup = setupOf({ own: [] });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    await applyAndVerify(user);
    expect(engine.runs).toEqual([PLAN, look(), [...look(), '--enable-restore', ...LISTS], [...run(), '--enable-restore', ...LISTS], ['verify', '--profile', PROFILE, ...LISTS]]);
  });

  it('shows the places on a network that the check after the setup looks at, and asks for them only with the tick', async () => {
    engine.setup = setupOf({ own: [], networkPaths: ['\\\\server\\share\\my\nnotes\u202E.txt', '//backup/plan.txt'] });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    expect(lastRun()).toEqual([...look(), '--enable-restore', ...LISTS]);

    await inOwn(user, (dialog) => {
      expect(within(dialog).getByText('It checks places on your network or another computer')).toBeVisible();
      // Each on one line, without the character that turns the reading direction.
      expect(within(dialog).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['\\\\server\\share\\my notes.txt', '//backup/plan.txt']);
    });
    await user.click(placesSwitch());
    await applyAndVerify(user);
    expect(lastRun()).toEqual(['verify', '--profile', PROFILE, '--restore-filter', 'apps.demo,_manifest', '--only', 'browser,apps.demo']);
  });

  it('checks nothing that the setup restores after a run without a chosen part', async () => {
    engine.setup = setupOf({ modules: [], own: [], networkPaths: ['\\\\server\\share\\notes.txt'] });
    const user = await openSetup(App);
    expect(placesSwitch()).not.toBeChecked();
    await applyAndVerify(user);
    expect(engine.runs.slice(-2)).toEqual([[...run(), '--only', 'browser'], ['verify', '--profile', PROFILE, '--no-restore', '--only', 'browser']]);
  });

  it('leaves the word out of the check after a setup without the tick', async () => {
    const user = await openSetup(App);
    await switchSettingsOn(user);
    await applyAndVerify(user);
    expect(lastRun()).toEqual(['verify', '--profile', PROFILE, ...LISTS]);
  });

  it('asks the engine for nothing when nothing is ticked, because it would take every app', async () => {
    engine.setup = setupOf({ modules: [] });
    const user = await openSetup(App);
    await tick(user, 'browser');
    expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
    expect(screen.getByRole('button', { name: 'Done' })).toBeVisible();
    expect(engine.runs).toEqual([PLAN, look()]);
  });

  it('starts no preview when the engine cannot say what the setup does', async () => {
    engine.fail = (command) => (command === 'plan' ? { code: 'MANIFEST_VALIDATION_ERROR', message: 'This setup cannot be read' } : null);
    await openSetup(App, { looks: false });
    expect(await screen.findByText('This setup cannot be read')).toBeVisible();
    expect(engine.runs).toEqual([PLAN]);
  });

  it('starts no preview from an answer with another shape', async () => {
    for (const planData of [
      { restoreEntries: { '0': OWN } }, { restoreEntries: ['copy'] }, { restoreEntries: [{ target: '/home/user/.demorc' }] }, { restoreEntries: [{ ...OWN, target: 7 }] },
      { networkPaths: '\\\\server\\share' }, { networkPaths: [{ path: '//server/share' }] }, [], 'none',
    ]) {
      installSetup(setupOf(), { alter: (command, _args, data) => (command === 'plan' ? planData : data) });
      await openSetup(App, { looks: false });
      expect(await screen.findByText('The engine gave an answer that this app cannot read. Update the app, then try again.'), JSON.stringify(planData)).toBeVisible();
      expect(engine.runs).toEqual([PLAN]);
      cleanup();
    }
  });

  describe('with an engine that says everything in one look', () => {
    const SAYS_ALL = { features: { restoreFilter: { manifestEntries: '_manifest' }, captureNames: true, previewNetworkPaths: true } };
    const oneLook = ['apply', '--profile', PROFILE, '--dry-run', '--show-left-out'];
    const install = (rest: Partial<FakeSetup> = {}, more: Parameters<typeof installSetup>[1] = {}) =>
      installSetup(setupOf({ saysAll: true, ...rest }), { capabilities: capabilitiesOf(SAYS_ALL), ...more });

    it('asks the engine once to open a save, and pins every later command to the file of that answer', async () => {
      install({ own: [], networkPaths: ['//backup/plan.txt'], onlySecrets: true });
      const user = await openSetup(App);
      expect(engine.runs).toEqual([oneLook]);
      expect(screen.getByText('This setup checks 1 place on your network')).toBeVisible();
      expect(screen.getByText(/^This setup names secrets for Home Manager/)).toBeVisible();

      await switchSettingsOn(user);
      expect(placesSwitch()).not.toBeChecked();
      await apply(user);
      expect(engine.runs.slice(1)).toEqual([[...look(), '--enable-restore', ...LISTS], [...run(), '--enable-restore', ...LISTS]]);
    });

    it('gives the saved choices to that one look', async () => {
      install({}, { choicesPath: '/test/choices.json' });
      await openSetup(App);
      expect(engine.runs).toEqual([[...oneLook, '--choices', '/test/choices.json']]);
    });

    it('starts nothing from an answer without the file that it is about', async () => {
      install({}, { alter: (_command, _args, data) => ({ ...data, manifest: undefined }) });
      await openSetup(App, { looks: false });
      expect(await screen.findByText('The engine gave an answer that this app cannot read. Update the app, then try again.')).toBeVisible();
      expect(engine.runs).toEqual([oneLook]);
    });

    it('says what the engine says of a save that it cannot read', async () => {
      install({}, { fail: () => ({ code: 'MANIFEST_VALIDATION_ERROR', message: 'This setup cannot be read' }) });
      await openSetup(App, { looks: false });
      expect(await screen.findByText('This setup cannot be read')).toBeVisible();
      expect(engine.runs).toEqual([oneLook]);
    });
  });

  it('asks what a setup does with the saved choices, and without them when there are none', async () => {
    for (const choicesPath of ['/test/choices.json', null]) {
      installSetup(setupOf(), { choicesPath, capabilities: capabilitiesOf() });
      await openSetup(App);
      expect(engine.runs[0]).toEqual([...PLAN, ...(choicesPath ? ['--choices', choicesPath] : [])]);
      cleanup();
    }
  });

  it('runs a setup with a comma in an id only as a whole', async () => {
    engine.setup = setupOf({ apps: ['browser', 'editor,player', 'notes'].map(appRow) });
    const user = await openSetup(App);
    await tick(user, 'notes');
    expect(await screen.findByText(/^Endstate cannot leave out apps of this setup, because “editor,player” has an unclear/)).toBeVisible();
    expect(startButton()).toBeDisabled();
    expect(lastRun()).toEqual(look());

    await user.click(screen.getByRole('button', { name: 'Select all apps' }));
    await user.click(startButton());
    await finished();
    expect(lastRun()).toEqual(run());
  });

  describe('a run that reports the Home Manager configuration', () => {
    const FLAKE = '/home/user/dotfiles#user';
    const resultRow = () => screen.getByText('Home Manager configuration');

    async function runIt(home: Array<{ status: string; reason?: string; message?: string }>, homeManager: Record<string, unknown> | undefined, runError: { code: string; message: string } | null = null) {
      const inRun = (command: string, args: string[]) => isRun([command, ...args]);
      installSetup(setupOf(), {
        fail: (command, args) => (inRun(command, args) ? runError : null),
        alter: (command, args, data) => (inRun(command, args) ? { ...data, homeManager } : data),
        alterEvents: (command, args, events) => (inRun(command, args) && home.length ? [
          ...events, { event: 'phase', phase: 'config' }, ...home.map((item) => ({ event: 'item', id: FLAKE, name: 'home-manager', driver: 'nix', reason: '', ...item })),
        ] : events),
      });
      await openSetup(App).then((user) => user.click(startButton()));
      await finished();
      // One row, and no app: the setup has the one app that it installed.
      expect(resultRow()).toBeVisible();
      expect(within(screen.getByRole('group', { name: 'The result' })).getAllByRole('button').map((count) => count.textContent)).toEqual(['1 installed']);
      return resultRow().textContent;
    }

    it('names it as done, in one row for the start and the end', async () => {
      const home = [{ status: 'configuring', message: 'Activating' }, { status: 'configured', message: 'Activated home-manager generation 3' }];
      expect(await runIt(home, { flake: FLAKE, generated: false, activated: true })).toBe('Home Manager configurationIt is active now');
      expect(screen.queryByText(/dotfiles/)).toBeNull();
    });

    it('names it when only the result says so', async () => {
      expect(await runIt([], { flake: FLAKE, generated: false, activated: true })).toBe('Home Manager configurationIt is active now');
    });

    it('calls a failure one of the configuration, first in the list', async () => {
      const home = [{ status: 'failed', reason: 'target_collision', message: 'Home-manager targets overlap another selected settings writer' }];
      const row = await runIt(home, { flake: FLAKE, activated: false }, { code: 'RESTORE_FAILED', message: 'Selected settings writers have overlapping targets.' });
      expect(row).toBe('Home Manager configurationCouldn\'t activate this configuration. Another part of this setup writes the same files');
      expect(screen.getByRole('alert')).toHaveTextContent('Selected settings writers have overlapping targets.');
    });

    it('says what to do when the person has a configuration of their own', async () => {
      const home = [{ status: 'action_required', reason: 'external_home_manager', message: 'Import the generated module to apply these settings.' }];
      const row = await runIt(home, { flake: FLAKE, activated: false, ownershipAction: { owner: 'external', action: 'import_generated_module', required: true, modulePath: '/home/user/module.nix', message: home[0].message } });
      expect(row).toContain('Import the module that Endstate made into it');
      await userEvent.click(screen.getByRole('button', { name: 'See them: Home Manager configuration' }));
      expect(screen.getByRole('dialog')).toHaveTextContent('/home/user/module.nix');
    });

    it('says that the outcome is not known for a status that it does not know', async () => {
      expect(await runIt([{ status: 'postponed' }], { flake: FLAKE, activated: false })).toBe('Home Manager configurationWhat happened to it is not known');
    });
  });
});
