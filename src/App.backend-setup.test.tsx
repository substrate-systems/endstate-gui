/** The arguments that the app gives the engine for the answer to the one-time setup. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashOf } from './test/fake-setup-engine';
import { PROFILE, engine, finished, installSetup, openSetup, removeSetup, showList, switchSettingsOn, tick, tickSettings, ticks } from './test/setup-app';
import { atCounts } from './test/setup-flow';
import { cleanup, screen, within } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const required = { code: 'backend_setup_required', message: '1 program needs a setup that happens once on this computer and needs the administrator password.', driver: 'nix' };
/** One program installs either way, one waits for the setup. */
const apps = [
  { id: 'browser', ref: 'org.example.Browser', driver: 'flatpak', status: 'to_install' },
  { id: 'editor', ref: 'nixpkgs#editor', driver: 'nix', status: 'skipped', reason: 'backend_unavailable' },
];
const editorFiles = {
  id: 'apps.editor', name: 'Editor', owners: ['editor'], start: 'files' as const,
  entries: [{ type: 'copy', source: 'configs/editor/words.dic', target: '/test/editor/words.dic' }],
};

async function lookThenPress(...names: string[]): Promise<string[]> {
  const user = await openSetup(App);
  // The program that waits is a part of the run, and says so with its tick.
  expect(await ticks(user, 'browser', 'editor')).toEqual(['on', 'on']);
  const waits = screen.getByRole('button', { name: /^editor, / }).getAttribute('aria-label');
  expect(waits?.includes('needs the one-time setup')).toBe(!!engine.setup.warnings);
  expect(engine.runs.flat()).not.toContain('--bootstrap-backends');
  expect(engine.runs.flat()).not.toContain('--no-bootstrap');
  for (const name of names) await user.click(screen.getByRole('button', { name }));
  await finished();
  return engine.runs[engine.runs.length - 1];
}

describe('App one-time setup arguments', () => {
  beforeEach(() => installSetup({ apps, warnings: [required] }));
  afterEach(() => {
    removeSetup();
    localStorage.clear();
  });

  it('adds consent to the apply after a yes', async () => {
    const args = await lookThenPress('Set it up', 'Install 2 apps');
    expect(args).toContain('--bootstrap-backends');
    expect(args).not.toContain('--no-bootstrap');
  });

  it('adds the refusal for Chocolatey too, when the question stays without an answer', async () => {
    installSetup({ apps, warnings: [{ ...required, driver: 'chocolatey' }] });
    const args = await lookThenPress('Install 1 app');
    expect(args).toContain('--no-bootstrap');
  });

  it('adds the refusal to the apply after a no', async () => {
    const args = await lookThenPress('Install 1 app');
    expect(args).toContain('--no-bootstrap');
    expect(args).not.toContain('--bootstrap-backends');
  });

  it('gives an engine without these warnings the arguments it had before', async () => {
    engine.setup = { apps };
    const args = await lookThenPress('Install 1 app');
    expect(args).toEqual(['apply', '--profile', PROFILE, '--expect-manifest-hash', hashOf(engine.setup), '--only', 'browser,editor']);
  });

  it('adds no answer to a dry run', async () => {
    localStorage.setItem('tauri:endstate-gui-settings', JSON.stringify({ dryRunEnabled: true, dryRunDefaultCorrected: true }));
    const user = await openSetup(App);
    await user.click(screen.getByRole('button', { name: 'Install 1 app' }));
    expect(await screen.findByRole('heading', { name: 'This was only a try, so nothing was installed' })).toBeVisible();
    expect(engine.runs[engine.runs.length - 1]).toEqual(['apply', '--profile', PROFILE, '--expect-manifest-hash', hashOf(engine.setup), '--dry-run', '--only', 'browser,editor']);
  });
});

describe('An app that waits for the one-time setup', () => {
  const things = { apps, modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }] };
  afterEach(() => { cleanup(); removeSetup(); });
  it.each(['works', 'terminal'] as const)('keeps its place after a no to it, when the engine looks again without it (%s)', async (oneTime) => {
    installSetup({ ...things, oneTime });
    const user = await openSetup(App);
    await tick(user, 'editor');
    // The engine speaks of the setup only while the lists have an app that needs it.
    await switchSettingsOn(user);
    await showList(user);
    expect(within(screen.getByRole('region', { name: /^Need the one-time setup/ })).getByRole('button', { name: /^editor/ })).toBeVisible();
    expect(screen.queryByRole('region', { name: /^Get these yourself/ })).toBeNull();
    expect(screen.queryByRole('region', { name: 'One-time setup' })).toBeNull();

    await tick(user, 'editor');
    expect(screen.getByRole('region', { name: 'One-time setup' })).toHaveTextContent(oneTime === 'works' ? 'NixSet up once, with your password. 1 app comes from it' : '1 program needs a setup that happens once on this computer.');
    expect(screen.getByTestId('setup-flow-apply')).toHaveTextContent('Install 1 app');
  });

  it.each(['works', 'terminal'] as const)('is counted alike below the apps and in the question (%s)', async (oneTime) => {
    const names = ['editor', 'painter', 'player'];
    installSetup({ apps: [apps[0], ...names.map((id) => ({ ...apps[1], id, ref: `nixpkgs#${id}` }))], oneTime });
    const user = await openSetup(App);
    const question = () => screen.getByRole('region', { name: 'One-time setup' });
    const counts = () => atCounts(() => screen.getByRole('group', { name: 'In this setup' }));
    const listed = async () => {
      await user.click(within(question()).getByRole('button', { name: /^See them: / }));
      const items = within(screen.getByRole('dialog')).getAllByRole('listitem').map((item) => item.textContent);
      await user.keyboard('{Escape}');
      return items;
    };
    if (oneTime === 'works') {
      expect(question()).toHaveTextContent('3 apps come from it');
      expect(counts()).toHaveTextContent('3 need the one-time setup');
      await user.click(screen.getByRole('button', { name: 'Set it up' }));
    }
    expect(question()).toHaveTextContent(oneTime === 'works' ? '3 of these apps need it' : '3 programs need a setup');
    if (oneTime === 'terminal') expect(counts()).toHaveTextContent('3 need the one-time setup');
    expect(await listed()).toEqual(['“editor”', '“painter”', '“player”']);

    // Endstate has not looked since this tick, so the number of the engine is about one more app.
    await tick(user, 'editor');
    if (oneTime === 'terminal') {
      expect(question()).toHaveTextContent('Some apps here need a setup that happens once on this computer and needs the administrator password.');
      expect(question()).not.toHaveTextContent(/\d/);
      expect(counts()).toHaveTextContent('2 need the one-time setup');
    } else expect(question()).toHaveTextContent('2 of these apps need it');
    if (oneTime === 'works') expect(screen.getByTestId('setup-flow-apply')).toHaveTextContent('Install 3 apps');
    expect(await listed()).toEqual(['“painter”', '“player”']);
  });

  it.each([['fails', 'The one-time setup did not work, so the programs that need it were left out.'], ['terminal', 'Some apps here need a setup that happens once on this computer and needs the administrator password.']] as const)(
    'has one number after the run too, when two packages are one app (%s)', async (oneTime, words) => {
      const packages = ['windows:winget:Painter.Painter', 'windows:chocolatey:painter'].map((sourceId, at) => ({ ...apps[1], id: `painter-${at}`, name: 'Painter', ref: `nixpkgs#painter-${at}`, mapping: { sourceId } }));
      installSetup({ apps: [...apps, ...packages], oneTime });
      const user = await openSetup(App);
      // Without this yes, Install leaves out what needs the setup.
      if (oneTime === 'fails') await user.click(screen.getByRole('button', { name: 'Set it up' }));
      await user.click(screen.getByTestId('setup-flow-apply'));
      await finished();
      const box = screen.getByRole('region', { name: 'One-time setup' });
      expect(box).toHaveTextContent(words);
      expect(box).not.toHaveTextContent(/\d/);
      expect(screen.getByRole('group', { name: 'The result' })).toHaveTextContent('2 need the one-time setup');
      await user.click(within(box).getByRole('button', { name: /^See them: / }));
      expect(within(screen.getByRole('dialog')).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['“editor”', '“Painter”']);
    });

  it('has one button for another look, also when the look failed at an app', async () => {
    const setup = { apps: [...apps, { id: 'viewer', ref: 'org.example.Viewer', driver: 'flatpak', status: 'to_install' }], oneTime: 'terminal' as const };
    installSetup(setup);
    await openSetup(App);
    expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
    cleanup();

    installSetup({ ...setup, apps: setup.apps.map((app) => (app.id === 'viewer' ? { ...app, status: 'failed', reason: 'install_failed' } : app)) });
    await openSetup(App);
    expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
  });

  it('offers no run without it when nothing else is ticked', async () => {
    installSetup({ ...things, oneTime: 'works' });
    const user = await openSetup(App);
    expect(screen.getByRole('button', { name: 'Set it up' })).toBeEnabled();
    await tick(user, 'browser');
    expect(screen.getByTestId('setup-flow-apply')).toHaveTextContent('Install 1 app');
    expect(screen.queryByRole('button', { name: 'Set it up' })).toBeNull();
  });

  it('keeps the plain files in the save after going on without their app', async () => {
    installSetup({
      apps: [{ ...apps[0], status: 'present' }, apps[1]], oneTime: 'works',
      modules: [editorFiles, ...things.modules],
    });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    await user.click(screen.getByTestId('setup-flow-apply'));
    expect(await finished()).toHaveTextContent('1 needs the one-time setup');
    expect(screen.queryByText(/did not come back/)).toBeNull();
    expect(screen.getByText('Settings came back: Browser')).toBeVisible();
    expect(screen.getByText(/Some settings stayed in the save\./)).toBeVisible();
  });

  it('offers only the one-time setup when the only settings files are already here', async () => {
    installSetup({
      apps: [apps[1]], oneTime: 'works',
      modules: [{ ...editorFiles, start: undefined }],
      files: { [editorFiles.entries[0].target]: 'skipped_up_to_date' },
    });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    expect(screen.queryByRole('button', { name: 'Set it up' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Install 1 app' })).toBeEnabled();
    expect(screen.getByRole('region', { name: 'One-time setup' })).toBeVisible();
  });

  it('offers to go on without the setup once a setting that needs no app is ticked', async () => {
    installSetup({ apps: [apps[1]], oneTime: 'works', modules: [{ id: 'desktop.clock', name: 'Clock' }] });
    const user = await openSetup(App);
    await switchSettingsOn(user);
    await tickSettings(user, 'Clock');
    expect(await screen.findByRole('button', { name: 'Set it up' })).toBeEnabled();
    expect(screen.getByTestId('setup-flow-apply')).toHaveTextContent('Bring back');
  });

  it('does not say that nothing was installed when the setup was, and no app came', async () => {
    const failed = { status: 'failed', reason: 'install_failed' } as const;
    installSetup({ apps, oneTime: 'works', ends: { browser: failed, editor: failed } });
    const user = await openSetup(App);
    await user.click(screen.getByRole('button', { name: 'Set it up' }));
    await user.click(screen.getByRole('button', { name: 'Install 2 apps' }));
    await finished();
    expect(screen.getByRole('heading', { name: 'No app was installed' })).toBeVisible();
    expect(screen.getByTestId('way-back')).toHaveTextContent('No app was installed, so there is none to undo. The one-time setup stays on this computer.');
  });

  it('says no more than that no app came when the setup stopped half-way', async () => {
    installSetup({ apps: [apps[1]], oneTime: 'fails' });
    const user = await openSetup(App);
    await user.click(screen.getByRole('button', { name: 'Install 1 app' }));
    await finished();
    expect(screen.getByTestId('way-back')).toHaveTextContent(/^No app was installed, so there is none to undo$/);
  });

  it('says that nothing was installed after a no', async () => {
    const failed = { status: 'failed', reason: 'install_failed' } as const;
    installSetup({ apps, oneTime: 'works', ends: { browser: failed } });
    const user = await openSetup(App);
    await user.click(screen.getByRole('button', { name: 'Install 1 app' }));
    await finished();
    expect(screen.getByTestId('way-back')).toHaveTextContent('Nothing was installed, so there is nothing to undo');
  });
});
