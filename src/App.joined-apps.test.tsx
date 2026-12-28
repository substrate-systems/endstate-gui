/** One row and one count per app, from the preview to the check after the run. The engine sends one action per entry. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capabilitiesOf } from './test/fake-setup-engine';
import { engine, finished, installSetup, isRun, listOf, looked, openSetup, removeSetup, showList, tick, ticks } from './test/setup-app';
import { act, screen, waitFor, within } from './test/test-utils';
import type { ApplyAction } from './types';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const skippedOnLinux = (id: string, name: string, moduleId: string, sourceId: string, reason: string): ApplyAction => ({
  id, ref: null, driver: 'catalog', name, status: 'skipped', reason,
  mapping: { sourceId, class: 'unsupported', reason, moduleId },
});

function linuxApps(sprocketReason: string): ApplyAction[] {
  const sprocket = (id: string, ref: string) => skippedOnLinux(id, 'Sprocket', 'apps.sprocket', `winget:${ref}`, sprocketReason);
  return [
    {
      id: 'cog-cog', ref: 'org.example.Cog', driver: 'flatpak', name: 'Cog', status: 'to_install',
      mapping: { sourceId: 'winget:Cog.Cog', class: 'exact', moduleId: 'apps.cog' },
    },
    skippedOnLinux('cog', 'Cog', 'apps.cog', 'chocolatey:cog', 'duplicate_package'),
    sprocket('sprocket', 'Sprocket.Suite'),
    sprocket('sprocket-store', '9ZZSPROCKET01'),
    skippedOnLinux('substratesystems-endstate', 'Endstate', 'apps.endstate', 'winget:SubstrateSystems.Endstate', 'unsupported_on_linux'),
  ];
}

function useWindows() {
  const winget = (id: string, ref: string, name: string, status = 'to_install'): ApplyAction => ({ id, ref, driver: 'winget', source: 'winget', name, status });
  const map = { 'Sprocket.Suite': 'apps.sprocket', '9ZZSPROCKET01': 'apps.sprocket', 'SubstrateSystems.Endstate': 'apps.endstate' };
  installSetup({
    apps: [
      winget('sprocket', 'Sprocket.Suite', 'Sprocket'),
      { ...winget('sprocket-store', '9ZZSPROCKET01', 'Sprocket (Preview)'), source: 'msstore' },
      winget('lathe', 'Vendor.Lathe', 'Lathe'),
      winget('substratesystems-endstate', 'SubstrateSystems.Endstate', 'Endstate', 'present'),
    ],
  }, { capabilities: capabilitiesOf({ os: 'windows' }), alter: (command, _args, data) => (command === 'apply' ? { ...data, configModuleMap: map } : data) });
}

/** The rows of the list that are about an app. */
const rowsOf = (name: string) => screen.getAllByRole('button', { name: new RegExp(`^${name}(?: \\(Preview\\))?, `) }).map((row) => row.closest('li')!);
const counts = (label: string) => within(screen.getByRole('group', { name: label })).getAllByRole('button').map((count) => count.textContent);

describe('App: one row and one count per app', () => {
  beforeEach(() => installSetup({ apps: linuxApps('consent_required') }, {
    choicesPath: '/test/choices.json',
    capabilities: capabilitiesOf({ os: 'linux' }),
    before: () => { if (engine.saved.length) engine.setup = { apps: linuxApps('excluded_by_profile') }; },
    alter: (command, args, data) => (isRun([command, ...args]) ? { ...data, outcome: 'partial' } : data),
  }));
  afterEach(() => {
    removeSetup();
    localStorage.clear();
  });

  it('counts each app once on Linux, from the preview to the check', async () => {
    const user = await openSetup(App);
    expect(counts('In this setup')).toEqual(['1 ready', '1 already here', '1 needs your choice']);
    await showList(user);
    expect(rowsOf('Cog')).toHaveLength(1);
    expect(rowsOf('Cog')[0]).toHaveTextContent('CogSource: FlatpakPackage: org.example.Cog');
    expect(rowsOf('Sprocket')).toHaveLength(1);

    // Endstate is here: it says so, and offers nothing.
    expect(rowsOf('Endstate')).toHaveLength(1);
    expect(rowsOf('Endstate')[0]).toHaveTextContent('You are using it now');
    expect(await ticks(user, 'Endstate')).toEqual(['none']);
    expect(rowsOf('Endstate')[0]).not.toHaveTextContent(/option/);

    // One choice for the app is the choice for both of its entries.
    await user.click(screen.getByRole('button', { name: /^Sprocket, / }));
    await user.click(await screen.findByRole('radio', { name: /^Leave it out/ }));
    await waitFor(() => expect(engine.saved).toEqual([{
      'winget:Sprocket.Suite': { skip: true },
      'winget:9ZZSPROCKET01': { skip: true },
    }]));
    await looked();
    await user.keyboard('{Escape}');

    let release = () => {};
    engine.hold = new Promise(resolve => { release = resolve; });
    await user.click(screen.getByRole('button', { name: 'Install 1 app' }));

    // While it runs, each app of the setup keeps its place, once.
    await screen.findByRole('heading', { name: 'Setting up this computer' });
    const tiles = within(screen.getByRole('group', { name: 'Apps' })).getAllByRole('button');
    expect(tiles.filter((app) => /^Cog, /.test(app.getAttribute('aria-label')!))).toHaveLength(1);
    expect(tiles.filter((app) => app.dataset.look === 'wait' || app.dataset.look === 'busy').map((app) => app.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^Cog, /)]);
    expect(listOf(engine.runs[engine.runs.length - 1], '--only')).toEqual(['cog-cog', 'cog']);
    await act(async () => release());

    await finished();
    expect(counts('The result')).toEqual(['1 installed', '1 already here', '1 left out']);
    await showList(user);
    expect(rowsOf('Cog')).toHaveLength(1);

    engine.alter = (_command, args) => ({
      summary: { total: 2, pass: 1, fail: 0, skipped: 1 },
      results: [
        { type: 'app', id: 'cog-cog', name: 'Cog', status: 'pass' },
        { type: 'app', id: 'cog', name: 'Cog', status: 'skipped', reason: 'duplicate_package' },
      ].filter(({ id }) => listOf(args, '--only')?.includes(id)),
    });
    await user.click(screen.getByRole('button', { name: 'Check it' }));
    // The check is about the apps of the run.
    expect(await screen.findByText('1 of 1 checks passed')).toBeVisible();
    expect(screen.getByText('1 app passed')).toBeVisible();
  }, 20_000);

  it('has one row for each app after a run that skipped only an entry of it', async () => {
    engine.setup = { apps: linuxApps('consent_required').filter(({ name }) => name !== 'Sprocket') };
    const user = await openSetup(App);
    await user.click(screen.getByRole('button', { name: 'Install 1 app' }));
    await finished();
    expect(counts('The result')).toEqual(['1 installed', '1 already here']);
    await showList(user);
    expect(rowsOf('Cog')).toHaveLength(1);
  });

  it('leaves out every entry of an unticked app, and leaves Windows as it is', async () => {
    useWindows();
    const user = await openSetup(App);

    expect(counts('In this setup')).toEqual(['2 ready', '1 already here']);
    await showList(user);
    expect(rowsOf('Endstate')[0]).not.toHaveTextContent('You are using it now');

    await tick(user, 'Sprocket');
    expect(counts('In this setup')).toEqual(['1 ready', '1 already here', '1 left out']);
    await user.click(screen.getByRole('button', { name: 'Install 1 app' }));
    await finished();
    expect(listOf(engine.runs.find(isRun), '--only')).toEqual(['lathe', 'substratesystems-endstate']);
  });

  it('keeps both entries out after \u201cLeave all out\u201d and one tick', async () => {
    useWindows();
    const user = await openSetup(App);

    await showList(user);
    await user.click(screen.getByRole('button', { name: 'Leave all out' }));
    await tick(user, 'Lathe');
    await user.click(screen.getByRole('button', { name: 'Install 1 app' }));
    await finished();
    // An app that is here stays in the run, because the check after it looks at it.
    expect(listOf(engine.runs.find(isRun), '--only')).toEqual(['lathe', 'substratesystems-endstate']);
  });
});
