/** What a run of a setup gets, from the screen to the engine: nothing that the screen did not show, and no other lists than the last look. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capabilitiesOf, hashOf } from './test/fake-setup-engine';
import {
  engine, finished, installSetup, inOwn, inSettings, isLook, isRun, listOf, looked, openSetup, ownSwitch, removeSetup, settingsTicks, showList, startButton, switchSettingsOn, tick, tickSettings, ticks,
  type User,
} from './test/setup-app';
import { boxOf, rowOf } from './test/setup-flow';
import { cleanup, screen, waitFor, within } from './test/test-utils';
import { FILE_CHANGED } from './lib/setup-look';
import type { ApplyAction, RestoreEntryRow } from './types';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const app = (id: string, rest: Partial<ApplyAction> = {}): ApplyAction =>
  ({ id, ref: `Example.${id}`, driver: 'winget', name: id, status: 'to_install', ...rest });
const OWN: RestoreEntryRow = { type: 'copy', target: '/home/user/.demorc', source: './demorc' };
const CHANGED = 'This setup changed since you chose. Look at what is ticked.';
const OTHER = 'What this setup will do has changed. Look at it, then install.';

const press = (user: User) => user.click(startButton());
const lastRun = () => engine.runs.filter(isRun).pop();
const lastLook = () => engine.runs.filter(isLook).pop();

async function finish(user: User) {
  await press(user);
  await finished();
  return lastRun();
}

/** What the result says of ticked settings that the run left out. */
const notBack = () => screen.queryAllByText(/did not come back, because/).map((element) => element.textContent);

/** The person presses the button for the run, and the app shows something first. */
async function shows(user: User, notice: string) {
  await press(user);
  expect(await screen.findByText(notice)).toBeVisible();
  expect(lastRun()).toBeUndefined();
}

/** The setup file changed after the look at it, so the engine did nothing. The person looks at it again with their ticks. */
async function looksAgain(user: User, button: string) {
  expect(await screen.findByText(FILE_CHANGED)).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Nothing was done' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Go on without the settings' })).toBeNull();
  await user.click(screen.getByRole('button', { name: button }));
  await looked();
}

describe('what a run of a setup gets', () => {
  beforeEach(() => installSetup({ apps: [app('browser')] }));
  afterEach(removeSetup);

  it('gives a row and a box to each app of an id, also when another entry of that id is there for settings', async () => {
    installSetup({
      apps: [app('editor', { ref: null, driver: 'manual', name: 'Editor settings', status: 'skipped', manual: { verifyPath: '~/.editor' } }), app('editor', { name: 'Editor' }), app('notes')],
      modules: [{ id: 'apps.editor', name: 'Editor settings', owners: ['editor'] }],
    }, { file: JSON.stringify({ apps: [{ ID: 'editor' }, { Id: 'editor' }, { id: 'notes' }] }) });
    const user = await openSetup(App);
    expect(rowOf('Editor settings')).toHaveTextContent('Goes with “Editor”');
    await tick(user, 'Editor');
    expect(listOf(await finish(user), '--only')).toEqual(['notes']);
  });

  it('gives a row and a box to an app whose id the app reads in another way than the engine', async () => {
    installSetup({ apps: [app('ed\uFFFDtor', { name: 'Editor' }), app('player', { ref: null, driver: 'manual', name: 'Player', status: 'to_install' }), app('notes')] },
      { file: '{ "apps": [{ "id": "ed\\ud800tor" }, { "Id": "player" }, { "id": "notes" }] }' });
    const user = await openSetup(App);
    await tick(user, 'Editor');
    await tick(user, 'Player');
    expect(listOf(await finish(user), '--only')).toEqual(['notes']);
  });

  it('gives the engine no app that has no box, and keeps its row', async () => {
    installSetup({
      apps: [app('browser'), app('tool', { status: 'skipped', reason: 'filtered' }), app('chat', { status: 'skipped', reason: 'excluded_by_profile' })],
      modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }],
    });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    expect(screen.getByText('tool')).toBeVisible();
    expect(screen.getByText('chat')).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: /chat|tool/ })).toBeNull();
    expect(listOf(await finish(user), '--only')).toEqual(['browser', 'apps.browser']);
  });

  it('gives a list also when a package of the source system is in it', async () => {
    // The file has no such app, so the app cannot know this id from it.
    installSetup({ apps: [app('browser'), app('dnf:tool', { name: 'tool' })] }, { file: '{ "apps": [{ "id": "browser" }] }' });
    const user = await openSetup(App);
    expect(listOf(await finish(user), '--only')).toEqual(['browser', 'dnf:tool']);
  });

  it('keeps the skipped packages of the source system on screen in a preview with settings', async () => {
    installSetup({
      apps: [app('browser'), app('dnf:lib', { ref: null, driver: 'nix', name: 'some-lib', status: 'skipped', reason: 'no_package_identity' })],
      modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }],
    }, { file: '{ "apps": [{ "id": "browser" }] }' });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    expect(screen.getByText('some-lib')).toBeVisible();
  });

  it('keeps the list while a no is stored, also when the setup does not show that app any more', async () => {
    installSetup({ apps: [app('browser'), app('tool')], modules: [{ id: 'desktop.clock', name: 'Clock' }] });
    const user = await openSetup(App);
    await tick(user, 'tool');
    engine.setup.apps.pop();
    await user.click(screen.getByRole('switch', { name: /^Bring back / }));
    await looksAgain(user, 'Try again');
    await tickSettings(user, 'Clock');
    expect(listOf(await finish(user), '--only')).toEqual(['browser', 'desktop.clock']);
  });

  it('brings the files of the setup itself with the apps that are ticked, whole or not at all', async () => {
    installSetup({ apps: [app('browser'), app('tool')], own: [OWN, { type: 'home-manager', source: './home' }] });
    const user = await openSetup(App);
    await inOwn(user, (dialog) => expect(dialog).toHaveTextContent('Home Manager'));
    await user.click(ownSwitch());
    await looked();
    // The person hears that this look did not check it, before the setup starts.
    expect(screen.getByText(/^This setup brings its own Home Manager configuration\. Endstate did not check it, /)).toBeVisible();
    await inOwn(user, (dialog) => expect(dialog).toHaveTextContent('Endstate does not check it before the setup'));
    await tick(user, 'tool');
    const run = await finish(user);
    expect([listOf(run, '--only'), listOf(run, '--restore-filter')]).toEqual([['browser'], ['_manifest']]);
  });

  it('looks before a run that would do more than the screen says, and waits', async () => {
    installSetup({
      apps: [app('browser'), app('shell')],
      modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }, { id: 'desktop.shell', name: 'Shell settings', home: true }],
    });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    expect(screen.getByText(/Yours are kept for undo$/)).toBeVisible();
    await tickSettings(user, 'Shell');
    await shows(user, OTHER);
    expect(screen.getByText(/Settings are backed up first\. Undo does not bring back everything\. “See the settings” says what$/)).toBeVisible();
    await inSettings(user, (dialog) => expect(within(dialog).getByRole('group', { name: 'Also part of these settings' })).toHaveTextContent('Home Manager'));
    const looks = engine.runs.filter(isLook).length;
    await finish(user);
    expect(engine.runs.filter(isLook)).toHaveLength(looks);
  });

  it('looks before a run with other ticks, and goes on when that changes nothing on screen', async () => {
    installSetup({ apps: [app('browser'), app('tool')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }, { id: 'apps.tool', name: 'Tool', owners: ['tool'] }] });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    await tickSettings(user, 'Tool');
    const looks = engine.runs.filter(isLook).length;
    const run = await finish(user);
    expect(engine.runs.filter(isLook)).toHaveLength(looks + 1);
    expect(listOf(run, '--restore-filter')).toEqual(['apps.browser']);
    expect(listOf(lastLook(), '--restore-filter')).toEqual(['apps.browser']);
  });

  it('does not count settings that stay ticked and that no run brings', async () => {
    // The engine names no module for a Flatpak package, so the app cannot know whose the shared settings are.
    installSetup({
      apps: [app('browser'), app('tool'), app('paint', { driver: 'flatpak' })],
      modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }, { id: 'apps.tool', name: 'Tool', owners: ['tool'] }, { id: 'apps.toolbox', name: 'Toolbox', owners: ['tool'] }, { id: 'apps.shared', name: 'Shared', owners: ['paint'] }],
    });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    expect(screen.getByText('Bring back the settings of 4 apps')).toBeVisible();
    await tick(user, 'paint');
    // It names every module of a Winget package, and all of them go out with their app.
    await tick(user, 'tool');
    await user.click(screen.getByRole('switch', { name: /^Bring back / }));
    await switchSettingsOn(user);
    expect(boxOf('Bring back the settings of 1 app')).toHaveTextContent('The settings of 1 app are ticked, but not in this run.');
    await inSettings(user, (dialog) => expect(within(dialog).getByRole('checkbox', { name: /^Shared\s*Not in this run$/ })).toBeChecked());
    expect(listOf(await finish(user), '--restore-filter')).toEqual(['apps.browser', 'apps.shared']);
    expect(notBack()).toEqual(['Settings of Shared did not come back, because its app was not in this run. To bring them back, set up again with every app.']);
  });

  it('names the ticked settings of an app that the person left out, after the run too', async () => {
    installSetup({ apps: [app('browser'), app('tool')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }, { id: 'apps.tool', name: 'Tool', owners: ['tool'] }] });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    await tick(user, 'tool');
    // It came to this computer in between, so its settings could come. The app stays out as the person chose.
    engine.setup.apps[1] = app('tool', { status: 'present' });
    await press(user);
    await looksAgain(user, 'Back to your choices');
    expect(boxOf('Bring back the settings of 1 app')).toHaveTextContent('The settings of 1 app are ticked, but not in this run.');
    expect(listOf(await finish(user), '--restore-filter')).toEqual(['apps.browser', 'apps.tool']);
    expect(notBack()).toEqual(['Settings of Tool did not come back, because you left that app out. To bring them back, set up again with it.']);
  });

  it('says nothing of the kind when every ticked setting was in the run', async () => {
    installSetup({ apps: [app('browser'), app('tool')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }, { id: 'apps.tool', name: 'Tool', owners: ['tool'] }] });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    // The tick of its settings goes with the app, and the screen says so before the run.
    await tick(user, 'tool');
    await finish(user);
    expect(notBack()).toEqual([]);
  });

  it('needs no other look for a setup that the person leaves as it is', async () => {
    installSetup({ apps: [app('browser'), app('tool')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }] });
    const user = await openSetup(App);
    await finish(user);
    expect(engine.runs.map(([command]) => command)).toEqual(['plan', 'apply', 'apply']);
    cleanup();

    installSetup(engine.setup);
    const second = await openSetup(App);
    await switchSettingsOn(second);
    await finish(second);
    expect(engine.runs.map(([command]) => command)).toEqual(['plan', 'apply', 'apply', 'apply']);
    expect(screen.queryByText(CHANGED)).toBeNull();
  });

  it('shows what the setup writes itself as the last look has it', async () => {
    const LATER: RestoreEntryRow = { type: 'copy', target: '/home/user/.laterrc', source: './laterrc' };
    installSetup({ apps: [app('browser')], own: [OWN], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }] });
    const user = await openSetup(App);
    // The file of the setup changes between the first look and the preview with settings.
    engine.setup.own = [OWN, LATER];
    await user.click(screen.getByRole('switch', { name: /^Bring back / }));
    await looksAgain(user, 'Try again');
    await inOwn(user, (dialog) => expect(within(dialog).getByText('/home/user/.laterrc')).toBeVisible());
    // The person says yes to both, and then the file changes again.
    await user.click(ownSwitch());
    engine.setup.own = [OWN, { ...LATER, target: '/home/user/.thirdrc' }];
    await press(user);
    await looksAgain(user, 'Back to your choices');
    expect(screen.getByText(CHANGED)).toBeVisible();
    await inOwn(user, (dialog) => expect(within(dialog).getByText('/home/user/.thirdrc')).toBeVisible());
    expect(ownSwitch()).not.toBeChecked();
  });

  it('shows an app that came into the setup before the run looks again', async () => {
    installSetup({ apps: [app('browser'), app('tool')] });
    const user = await openSetup(App);
    await tick(user, 'tool');
    engine.setup.apps.push(app('player', { otherSource: 'https://packages.example' }));
    await press(user);
    await looksAgain(user, 'Back to your choices');
    expect(await ticks(user, 'browser', 'tool', 'player')).toEqual(['on', 'off', 'off']);
    expect(listOf(await finish(user), '--only')).toEqual(['browser']);
  });

  it('goes on after the file lost an app, with settings and without', async () => {
    for (const settings of [false, true]) {
      installSetup({ apps: [app('browser'), app('tool')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }, { id: 'apps.tool', name: 'Tool', owners: ['tool'] }] });
      const user = await openSetup(App);
      if (settings) await switchSettingsOn(user);
      engine.setup = { ...engine.setup, apps: [app('browser')], modules: engine.setup.modules!.slice(0, 1) };
      await press(user);
      await looksAgain(user, 'Back to your choices');
      expect(screen.queryByText('tool')).toBeNull();
      expect(listOf(await finish(user), '--only')).toEqual(settings ? ['browser', 'apps.browser'] : ['browser']);
      cleanup();
    }
  });

  it('shows settings that cannot come back without a box, and says why', async () => {
    installSetup({
      apps: [app('browser')],
      modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }, { id: 'desktop.clock', name: 'Clock settings', fails: 'settings_strategy_unavailable' }],
    });
    const user = await openSetup(App);
    expect(screen.getByText('Bring back the settings of 1 app')).toBeVisible();
    expect(screen.getByText(/can’t come along\. “See the settings” says why$/)).toBeVisible();
    await switchSettingsOn(user);
    expect(await settingsTicks(user, 'Clock')).toEqual(['none']);
    await inSettings(user, (dialog) => expect(within(dialog).getByTestId('config-module-selector-desktop')).toHaveTextContent(/Clock.+/));
    expect(listOf(await finish(user), '--restore-filter')).toEqual(['apps.browser']);
  });

  it('brings the ticks of settings back with the tick of their app', async () => {
    installSetup({
      apps: [app('browser'), app('tool')],
      modules: ['Browser', 'Tool'].map((name) => ({ id: `apps.${name.toLowerCase()}`, name, owners: [name.toLowerCase()] })),
    });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    await tickSettings(user, 'Tool');
    await tick(user, 'browser', 'tool');
    expect(await settingsTicks(user, 'Browser', 'Tool')).toEqual(['none', 'none']);
    await tick(user, 'browser', 'tool');
    expect(await settingsTicks(user, 'Browser', 'Tool')).toEqual(['on', 'off']);
    expect(listOf(await finish(user), '--restore-filter')).toEqual(['apps.browser']);
  });

  it('says nothing after the run of what the person left out', async () => {
    installSetup({
      apps: [app('browser')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }],
      own: [{ ...OWN, claimedModule: 'apps.unlisted' }],
    });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    expect(ownSwitch()).not.toBeChecked();
    await finish(user);
    expect(document.body).not.toHaveTextContent('--restore-filter');
    expect(document.body).not.toHaveTextContent('Compatibility not checked');
  });

  it('says what no run of the setup can bring, also when the answer to a look leaves it out', async () => {
    installSetup({ apps: [app('browser')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }], onlySecrets: true });
    const user = await openSetup(App);
    expect(screen.getByText(/^This setup names secrets for Home Manager, .* do not come$/)).toBeVisible();
    await switchSettingsOn(user);
    expect(screen.getAllByText(/^This setup names secrets for Home Manager, .* do not come$/)).toHaveLength(1);
  });

  it('sends the hash of the look with each run, and with each look after the first', async () => {
    installSetup({ apps: [app('browser'), app('tool')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }] });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    await tick(user, 'tool');
    await finish(user);
    const hashes = engine.runs.map((run) => listOf(run, '--expect-manifest-hash')?.[0]);
    expect(engine.runs.map(([command]) => command)).toEqual(['plan', 'apply', 'apply', 'apply', 'apply', 'verify'].slice(0, hashes.length));
    expect(new Set(hashes.slice(1, 5))).toEqual(new Set([hashOf(engine.setup)]));
  });

  it('refuses to look with an engine that does not have what a look needs', async () => {
    for (const lacks of [{ lacks: ['--show-left-out'] }, { lacks: ['--expect-manifest-hash'] }, { features: {} }]) {
      installSetup({ apps: [app('browser')] }, { capabilities: capabilitiesOf(lacks) });
      await openSetup(App, { looks: false });
      expect(await screen.findByText(/^Setting up needs a newer engine/), JSON.stringify(lacks)).toBeVisible();
      expect(engine.runs).toEqual([]);
      cleanup();
    }
  });

  it('starts no run from an answer without the apps', async () => {
    for (const actions of [undefined, null, 'none', [7], [{ ref: 'Example.browser' }]]) {
      installSetup({ apps: [app('browser')] }, { alter: (command, _args, data) => (command === 'apply' ? { ...data, actions } : data) });
      await openSetup(App).catch(() => undefined);
      expect(await screen.findByText('The engine gave an answer that this app cannot read. Update the app, then try again.'), JSON.stringify(actions)).toBeVisible();
      cleanup();
    }
  }, 20_000);

  it('changes only the ticks of the rows that are in view', async () => {
    // A few apps are all in sight, so the search is there only for many.
    const others = Array.from({ length: 16 }, (_, at) => app(`tool${at}`));
    installSetup({ apps: [app('browser'), app('browser tool'), app('chat'), app('player', { otherSource: 'https://packages.example' }), ...others] });
    const user = await openSetup(App);
    await showList(user);
    await user.type(screen.getByRole('searchbox'), 'browser');
    await user.click(screen.getByRole('button', { name: 'Turn all off' }));
    await user.clear(screen.getByRole('searchbox'));
    expect(await ticks(user, 'browser', 'browser tool', 'chat', 'player')).toEqual(['off', 'off', 'on', 'off']);
    // An app from an unusual place never gets its tick from a button for all.
    await user.click(screen.getByRole('button', { name: 'Turn all on' }));
    expect(await ticks(user, 'browser', 'browser tool', 'chat', 'player')).toEqual(['on', 'on', 'on', 'off']);
  });

  it('gives an app that waits for the one-time setup a tick, so that a person can leave it out', async () => {
    const waits = { driver: 'nix', status: 'skipped', reason: 'backend_unavailable' };
    installSetup({ apps: [app('browser', waits), app('tool', waits)], warnings: [{ code: 'backend_setup_required', message: 'Set up nix first.' }] });
    const user = await openSetup(App);
    expect(await ticks(user, 'browser')).toEqual(['on']);
    await tick(user, 'tool');
    await finish(user);
    expect(listOf(lastRun(), '--only')).toEqual(['browser']);
    expect(lastRun()).toContain('--bootstrap-backends');
  });

  it('runs with no other lists than those of the last look, whatever is ticked', async () => {
    let seed = 20261223;
    const random = (most: number) => (seed = (seed * 48271) % 2147483647) % most;
    for (let round = 0; round < 8; round += 1) {
      const apps = Array.from({ length: 2 + random(3) }, (_, i) => app(`app${i}`, random(4) === 0 ? { otherSource: 'https://packages.example' } : {}));
      installSetup({
        apps, own: random(2) ? [OWN] : [],
        modules: [
          { id: 'apps.app0', name: 'First', owners: ['app0'] }, { id: 'desktop.clock', name: 'Clock settings', home: random(2) === 0 },
        ],
      });
      const user = await openSetup(App);
      if (random(3)) await switchSettingsOn(user);
      for (let step = 0; step < 4; step += 1) {
        const one = async (boxes: HTMLElement[]) => { if (boxes.length > 0) await user.click(boxes[random(boxes.length)]); };
        const what = random(4);
        if (what === 0) await one(screen.queryAllByRole('switch', { name: 'Write the files of the setup' }));
        else if (what === 1) await inSettings(user, (dialog) => one(within(dialog).queryAllByRole('checkbox')));
        else { await showList(user); await one(screen.getAllByRole('checkbox')); }
        await looked();
        // With nothing turned on there is no such button.
        if (screen.queryByTestId('setup-flow-apply')?.hasAttribute('disabled') === false && random(2)) {
          await press(user);
          await waitFor(() => expect(screen.queryByRole('group', { name: 'The result' }) ?? screen.queryByText('The setup is ready to look at')).toBeTruthy());
          const run = engine.runs[engine.runs.length - 1];
          if (!isRun(run)) continue;
          const look = engine.runs[engine.runs.length - 2];
          expect(isLook(look), `round ${round}`).toBe(true);
          const lists = ({ flags = ['--only', '--restore-filter'], of }: { flags?: string[]; of: string[] }) => flags.map((flag) => listOf(of, flag));
          const isPlain = !listOf(look, '--only') && !listOf(look, '--restore-filter');
          if (isPlain) expect([listOf(run, '--only'), listOf(run, '--restore-filter')], `round ${round}`).toEqual([apps.map(({ id }) => id), undefined]);
          else expect(lists({ of: run }), `round ${round}`).toEqual(lists({ of: look }));
          break;
        }
      }
      cleanup();
    }
  }, 60_000);
});
