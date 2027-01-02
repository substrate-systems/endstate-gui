/** What a setup says of settings that stay in the save, and of those that are here before it. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from './test/test-utils';
import type { ApplyAction, EndstateCapabilitiesData, StayingItem } from './types';

vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';
import { capabilitiesOf, type FakeSetup } from './test/fake-setup-engine';
import { engine, finished, inSettings, installSetup, openSetup, ownSwitch, removeSetup, startButton, switchSettingsOn, tickSettings, type User } from './test/setup-app';

const app = (id: string, name: string): ApplyAction => ({ id, ref: `org.example.${id}`, name, driver: 'flatpak', status: 'to_install' });
const place = (id: string) => `/home/user/.config/${id}/a.conf`;
const moduleOf = (id: string, name: string) => ({ id: `apps.${id}`, name, owners: [id], entries: [{ type: 'copy', module: `apps.${id}`, source: `./configs/${id}/a.conf`, target: place(id) }] });
const stays = (id: string): StayingItem => ({ moduleId: `apps.${id}`, path: `./configs/${id}`, reason: 'no_place_on_this_system', message: 'These settings have no place on Linux, so they stay in the save.' } as StayingItem);

const SETUP: FakeSetup = {
  file: 'one', apps: [app('reader', 'Reader'), app('notes', 'Notes')],
  modules: [moduleOf('reader', 'Reader'), moduleOf('notes', 'Notes')],
  staying: [stays('example-7z')], names: { 'apps.example-7z': 'Example-7z File Manager' },
};
const FOUND = { folder: '/home/user/Settings from fresh-pc', programs: [], restorable: [], notWritten: [] };

/** An engine that can put settings in a folder and has names for a system, without what `lacks` says. */
function install(setup: Partial<FakeSetup> = {}, { lacks = [] as string[], fail }: { lacks?: string[]; fail?: typeof engine.fail } = {}) {
  const said = capabilitiesOf({ os: 'linux' });
  const commands = said.commands as unknown as Record<string, { supported: boolean; flags: string[] }>;
  const capabilities = { ...said, commands: {
    ...commands,
    ...(lacks.includes('--target') ? {} : { plan: { ...commands.plan, flags: [...commands.plan.flags, '--target'] } }),
    ...(lacks.includes('extract-settings') ? {} : { 'extract-settings': { supported: true, flags: ['--dry-run', '--also'] } }),
  } } as unknown as EndstateCapabilitiesData;
  const extracts: string[][] = [];
  installSetup({ ...SETUP, ...setup }, {
    capabilities, fail,
    recorded: (command, args) => { if (command !== 'extract-settings') return undefined; extracts.push(args); return { data: FOUND, events: [], error: null }; },
  });
  return extracts;
}
const inStays = async <T,>(user: User, act: (dialog: HTMLElement) => T): Promise<T> => {
  await user.click(screen.getByRole('button', { name: /stays? in the save$/ }));
  const found = await act(await screen.findByRole('dialog', { name: 'What stays in the save' }));
  await user.keyboard('{Escape}');
  return found;
};
const words = (dialog: HTMLElement) => within(dialog).getAllByRole('listitem').map((row) => row.textContent);
const run = async (user: User) => { await user.click(startButton()); await finished(); };
const asksForNames = () => engine.runs.filter((args) => args.includes('--target'));

afterEach(() => { cleanup(); removeSetup(); });

it('names an app whose settings stay as the catalogue does, before the setup and after it', async () => {
  install();
  const user = await openSetup(App);
  expect(asksForNames()).toEqual([['plan', '--profile', expect.any(String), '--target', 'linux']]);
  expect(await inStays(user, words)).toEqual([expect.stringMatching(/^Example-7z File Manager.*no place on Linux/)]);
  await switchSettingsOn(user);
  expect(await inSettings(user, (dialog) => within(dialog).getAllByText('Example-7z File Manager').length)).toBe(1);
  await run(user);
  expect(await inStays(user, words)).toEqual([expect.stringMatching(/^Example-7z File Manager/)]);
  // One question for one file.
  expect(asksForNames()).toHaveLength(1);
});

it.each([['has no such flag', { lacks: ['--target'] }], ['fails', { fail: (_: string, args: string[]) => (args.includes('--target') ? { code: 'INTERNAL_ERROR', message: 'No.' } : null) }]])('goes on with a name from the ID when the engine %s', async (_, how) => {
  install({}, how);
  const user = await openSetup(App);
  expect(await inStays(user, words)).toEqual([expect.stringMatching(/^Example 7z/)]);
});

it('takes the ID of a module that the catalogue does not know for no name', async () => {
  install({ names: { 'apps.example-7z': 'example-7z' } });
  const user = await openSetup(App);
  expect(await inStays(user, words)).toEqual([expect.stringMatching(/^Example 7z/)]);
});

it('does not ask for names when it has them all', async () => {
  install({ staying: [] });
  await openSetup(App);
  expect(asksForNames()).toEqual([]);
});

it('names what the person left out too, when the settings are off and when only one is', async () => {
  const extracts = install({ staying: [] });
  const user = await openSetup(App);
  // All of it can come, so nothing stays yet.
  expect(screen.queryByRole('button', { name: /in the save$/ })).toBeNull();
  await run(user);
  expect(await inStays(user, words)).toEqual([expect.stringMatching(/^Notes/), expect.stringMatching(/^Reader/)]);
  expect(extracts.map((args) => args[args.indexOf('--also') + 1].split(',').sort())).toEqual([['apps.notes', 'apps.reader']]);
  cleanup();

  install({ staying: [] });
  const again = await openSetup(App);
  await switchSettingsOn(again);
  await tickSettings(again, 'Notes');
  await run(again);
  expect(await inStays(again, words)).toEqual([expect.stringMatching(/^Notes/)]);
}, 20_000);

it('is as before with an engine that has no folder for settings', async () => {
  install({ staying: [] }, { lacks: ['extract-settings'] });
  const user = await openSetup(App);
  await run(user);
  expect(screen.queryByRole('button', { name: /in the save$/ })).toBeNull();
});

const REPLACES = 'Reader has settings here already. This setup replaces them.';
it('says before the setup that it replaces settings that are here, and after it that it did', async () => {
  install({ here: [place('reader')] });
  const user = await openSetup(App);
  // With the settings off nothing is replaced.
  expect(document.body).not.toHaveTextContent('settings here already');
  await switchSettingsOn(user);
  expect(document.body).toHaveTextContent(REPLACES);
  expect(await inSettings(user, (dialog) => within(dialog).getAllByText(/Has settings here already, which this setup replaces/).length)).toBe(1);
  await run(user);
  await user.click(screen.getByRole('button', { name: /^See them: .*Settings came back/ }));
  const rows = words(await screen.findByRole('dialog', { name: 'Settings after this setup' }));
  expect(rows).toContainEqual(expect.stringMatching(/^Reader.*What was here is replaced$/));
  expect(rows).toContainEqual(expect.stringMatching(/^Notes.*came back$/));
}, 20_000);

it('shows it before the run when the person ticks such settings later', async () => {
  install({ here: [] });
  const user = await openSetup(App);
  await switchSettingsOn(user);
  expect(document.body).not.toHaveTextContent('settings here already');
  // A file came after the look.
  engine.setup = { ...engine.setup, here: [place('reader')] };
  await tickSettings(user, 'Notes');
  await user.click(startButton());
  await screen.findByText('What this setup will do has changed. Look at it, then install.');
  expect(document.body).toHaveTextContent(REPLACES);
  expect(engine.runs.some((args) => args[0] === 'apply' && !args.includes('--dry-run'))).toBe(false);
});

it('says nothing of a file that has the saved content already', async () => {
  const target = place('reader');
  install({ here: [target], files: { [target]: 'skipped_up_to_date' } });
  const user = await openSetup(App);
  await switchSettingsOn(user);
  expect(document.body).not.toHaveTextContent('settings here already');
});

it('says it of a file of the setup itself too, as long as the setup writes that file', async () => {
  const target = '/home/user/.config/own.conf';
  install({ own: [{ type: 'copy', source: './own.conf', target }], here: [target] });
  const user = await openSetup(App);
  await switchSettingsOn(user);
  if (ownSwitch().getAttribute('aria-checked') === 'false') await user.click(ownSwitch());
  await waitFor(() => expect(document.body).toHaveTextContent('It is here already. This setup replaces it'));
  await user.click(ownSwitch());
  expect(document.body).not.toHaveTextContent('here already');
});
