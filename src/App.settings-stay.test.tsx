/** What a setup, its result and the question before a save is deleted say of settings that stay in the save. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderWithProviders, screen, userEvent, waitFor, within } from './test/test-utils';
import type { ApplyAction, EndstateCapabilitiesData } from './types';

vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';
import { capabilitiesOf, type FakeSetup } from './test/fake-setup-engine';
import { finished, installSetup, openSetup, PROFILE, removeSetup, startButton, switchSettingsOn } from './test/setup-app';

const app = (id: string, name: string, rest: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `org.example.${id}`, name, driver: 'flatpak', status: 'to_install', ...rest });
const moduleOf = (id: string, name: string) => ({ id: `apps.${id}`, name, owners: [id], entries: [{ type: 'copy', module: `apps.${id}`, source: `./configs/${id}/a.conf`, target: `/home/user/.config/${id}/a.conf` }] });
const SETUP: FakeSetup = {
  file: 'one', apps: [app('reader', 'Reader'), app('notes', 'Notes')], modules: [moduleOf('reader', 'Reader'), moduleOf('notes', 'Notes')],
  staying: [{ moduleId: 'apps.example-7z', displayName: 'Example-7z File Manager', path: './configs/example-7z', reason: 'no_place_on_this_system', message: 'These settings have no place on Linux, so they stay in the save.' }],
};
const NAMES: Record<string, string> = { 'apps.example-7z': 'Example-7z File Manager', 'apps.reader': 'Reader', 'apps.notes': 'Notes' };

/** An engine whose command gives what never comes, and what `--also` names. */
function install(setup: Partial<FakeSetup> = {}, { hasCommand = true, stays = ['apps.example-7z'], os = 'linux' as 'linux' | 'windows', files = [PROFILE], pause = undefined as ((command: string) => Promise<void> | undefined) | undefined } = {}) {
  const said = capabilitiesOf({ os });
  const capabilities = { ...said, features: { ...said.features, profileArchives: true }, commands: { ...said.commands, ...(hasCommand ? { 'extract-settings': { supported: true, flags: ['--dry-run', '--also'] } } : {}) } } as unknown as EndstateCapabilitiesData;
  const extracts: string[][] = [];
  installSetup({ ...SETUP, ...setup }, {
    capabilities,
    files,
    pause,
    recorded: (command, args) => {
      if (command === 'profile') return { data: { valid: true, errors: [] }, events: [], error: null };
      if (command !== 'extract-settings') return undefined;
      extracts.push(args);
      const also = args.includes('--also') ? args[args.indexOf('--also') + 1].split(',') : [];
      const programs = [
        ...stays.map((moduleId) => ({ moduleId, displayName: NAMES[moduleId], files: 1, values: 0, login: 'nothing_known', reasons: [{ reason: 'no_place_on_this_system', message: 'These settings have no place on Linux, so they stay in the save.' }] })),
        ...also.map((moduleId) => ({ moduleId, displayName: NAMES[moduleId], files: 2, values: 0, login: 'nothing_known', reasons: [{ reason: 'restored', message: 'Endstate also restores this here.' }] })),
      ];
      return { data: { folder: '/home/user/Settings from fresh-pc', programs, restorable: [], notWritten: [] }, events: [], error: null };
    },
  });
  return extracts;
}
const line = (name: string | RegExp) => screen.findByRole('button', { name });
const rowsOf = async (user: { click: (element: Element) => Promise<void> }, name: RegExp) => {
  await user.click(await line(name));
  return within(await screen.findByRole('dialog', { name: 'What stays in the save' })).getAllByRole('listitem').map((row) => row.textContent);
};

afterEach(() => { cleanup(); removeSetup(); });

it.each([
  // A saved set waits for its app, and a plain file is written without it.
  ['and nothing of it came', { id: 'apps.reader', name: 'Reader', owners: ['reader'] }, true],
  ['but not when its files came all the same', moduleOf('reader', 'Reader'), false],
])('counts an app that could not be installed, in the list and in the folder, %s', async (_, reader, counts) => {
  const extracts = install({ modules: [reader, moduleOf('notes', 'Notes')], ends: { reader: { status: 'failed', reason: 'install_failed', message: 'No.' } } });
  const user = await openSetup(App);
  expect(await line('See them: Settings of 1 app stay in the save')).toBeVisible();
  await switchSettingsOn(user);
  await user.click(startButton());
  await finished();
  await waitFor(() => expect(extracts).toHaveLength(2));
  expect(await rowsOf(user, counts ? /Keep this save: settings of 2 apps stay in it$/ : /Keep this save: settings of 1 app stay in it$/))
    .toEqual(['Example-7z File Manager1 fileThese settings have no place on Linux, so they stay in the save.', ...(counts ? ['Reader2 filesThe app could not be installed.'] : [])]);
  expect(extracts[1].includes('--also')).toBe(counts);
  expect(extracts.every((args) => args.includes('--dry-run'))).toBe(true);
});

it('counts an app that the person has to get alone and has not, before the setup too', async () => {
  const extracts = install({ apps: [app('reader', 'Reader', { driver: 'manual', reason: 'manual_required', status: 'skipped' }), app('notes', 'Notes')] });
  const user = await openSetup(App);
  expect(await rowsOf(user, /Settings of 2 apps stay in the save$/)).toContainEqual('Reader2 filesYou have to get this app yourself, and it is not here yet.');
  expect(extracts).toHaveLength(1);
  expect(extracts[0]).toEqual(expect.arrayContaining(['--also', 'apps.reader', '--dry-run']));
});

it('points to the switch and not to the folder for settings that were off', async () => {
  const extracts = install();
  const user = await openSetup(App);
  await user.click(startButton());
  await finished();
  expect(await line('See them: Keep this save: settings of 1 app stay in it')).toBeVisible();
  expect(screen.getByText(/The settings stayed off\. To bring them back, set up again and turn on their switch/)).toBeVisible();
  expect(extracts.some((args) => args.includes('--also'))).toBe(false);
});

it('says nothing of them when all come, also for a save from the same system', async () => {
  install({ staying: [] }, { stays: [] });
  const user = await openSetup(App);
  await switchSettingsOn(user);
  await user.click(startButton());
  await finished();
  expect(screen.queryByRole('button', { name: /in the save$|Keep this save/ })).toBeNull();
});

it('asks an older engine for nothing, and names what its answer has', async () => {
  const extracts = install({}, { hasCommand: false });
  const user = await openSetup(App);
  expect(screen.queryByRole('button', { name: /in the save$/ })).toBeNull();
  await user.click(startButton());
  await finished();
  expect(await rowsOf(user, /Keep this save: some settings of Example-7z File Manager stay in it$/)).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Put them in a folder' })).toBeNull();
  expect(extracts).toEqual([]);
});

it('installs while Endstate still looks at what stays', async () => {
  let isLooking = true;
  let goOn = () => {};
  const held = new Promise<void>((resolve) => { goOn = () => { isLooking = false; resolve(); }; });
  install({}, { pause: (command) => (command === 'extract-settings' && isLooking ? held : undefined) });
  const user = await openSetup(App);
  expect(await line('See them: Some settings of Example-7z File Manager stay in the save')).toBeVisible();
  expect(startButton()).toBeEnabled();
  await user.click(startButton());
  await finished();
  expect(isLooking).toBe(true);
  goOn();
  expect(await line('See them: Keep this save: settings of 1 app stay in it')).toBeVisible();
});

describe('the question before a save is deleted', () => {
  const ask = async () => {
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await user.click(await screen.findByTestId('intent-setup'));
    await user.click(await screen.findByRole('button', { name: /^About fresh-pc/ }));
    await user.click(await screen.findByRole('button', { name: 'Delete it' }));
    return screen.findByRole('dialog', { name: /^Delete .*\?$/ });
  };

  const ONLY_COPY = 'This save can be the only copy of settings that are not on this computer.';
  it.each([
    ['a save file', '/test/profiles/fresh-pc.endstate', true],
    ['a save file with an older engine', '/test/profiles/fresh-pc.endstate', false],
    ['an older save that lies unpacked in a folder', '/test/profiles/fresh-pc/manifest.jsonc', true],
    ['the same on Windows', 'C:\\test\\profiles\\fresh-pc\\Manifest.jsonc', true],
  ])('says that it can be the only copy, and asks the engine nothing, for %s', async (_, file, hasCommand) => {
    const extracts = install({}, { hasCommand, files: [file] });
    const question = await ask();
    await waitFor(() => expect(question).toHaveTextContent(`You cannot get it back. ${ONLY_COPY}`));
    expect(extracts).toEqual([]);
  });

  it('says it for no plain list of apps', async () => {
    install();
    const question = await ask();
    expect(question).toHaveTextContent('You cannot get it back.');
    expect(question).not.toHaveTextContent(ONLY_COPY);
  });
});
