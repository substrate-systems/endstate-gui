/** Set up from a save that is online: the app gets it into the folder of the saves once, and opens it there. */
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { loadSettings, saveSettings } from './settings';
import { capabilitiesOf } from './test/fake-setup-engine';
import { engine, installSetup, looked, PROFILE, removeSetup } from './test/setup-app';
import { cleanup, renderWithProviders, screen, waitFor, within } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./streaming-runner', async () => ({
  ...await vi.importActual<object>('./streaming-runner'), runEndstateStreaming: (await import('./test/setup-app')).stream,
}));
// The settings page asks the shell for a folder, and there is no shell here.
vi.mock('./components/app/settings/storage-location', () => ({ StorageLocation: () => null }));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

const SAVED = '2026-05-10T20:00:00Z';
const FOLDER = '/test/profiles/studio 2026-05-10 20.00.00';
const online = { signedIn: true, saves: [{ id: 'b-1', name: 'studio', versionCount: 2, totalSize: 1024, updatedAt: SAVED, latestVersionId: 'v-2' }] };
const pulls: string[][] = [];
let leftOut: string[] | undefined;
let writtenTo: string;
type PullFault = { code: string; message: string } | null;
let answersPull: () => PullFault = () => null;

beforeEach(() => {
  pulls.length = 0;
  leftOut = undefined;
  writtenTo = FOLDER;
  answersPull = () => { engine.files = [PROFILE, `${FOLDER}/manifest.jsonc`]; return null; };
  const capabilities = capabilitiesOf();
  installSetup({ apps: [{ id: 'notes', ref: 'org.example.Notes', name: 'Notes', driver: 'flatpak', status: 'to_install' }] }, {
    capabilities: { ...capabilities, features: { ...capabilities.features, hostedBackup: { supported: true, providerKind: 'endstate-cloud' } }, commands: { ...capabilities.commands, backup: { supported: true, flags: [] } } } as never,
    alter: (command, args, data) => {
      if (command !== 'backup') return data;
      if (args[0] === 'status') return { signedIn: online.signedIn, userId: 'person', email: 'person@example.com', issuerUrl: 'https://backup.example', subscriptionStatus: 'active' };
      if (args[0] === 'list') return { backups: online.saves };
      if (args[0] === 'versions') return { versions: [] };
      return { backupId: 'b-1', versionId: 'v-2', writtenTo, leftOut };
    },
    fail: (command, args) => {
      if (command !== 'backup' || args[0] !== 'pull') return null;
      pulls.push(args);
      return answersPull();
    },
  });
});
afterEach(() => { cleanup(); removeSetup(); });

async function openPlaces() {
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await user.click(await screen.findByTestId('intent-setup'));
  const place = await screen.findByRole('region', { name: 'Endstate Cloud' });
  return { user, save: await within(place).findByRole('button', { name: /^studio/ }) };
}
/** The storage of a test does not list its entries as properties. */
const stored = () => Array.from({ length: localStorage.length }, (_, at) => localStorage.getItem(localStorage.key(at)!)).join('\n');
const LINKED = /"profileBackupIds":\{[^}]*b-1/;
/** The file of the setup that the engine looked at last. */
const seen = () => engine.runs[engine.runs.length - 1]?.join(' ');

it('gets the save into a folder of its own, and looks at that file', async () => {
  const { user, save } = await openPlaces();
  await user.click(save);
  await looked();
  expect(pulls).toEqual([['pull', '--backup-id', 'b-1', '--to', FOLDER]]);
  expect(seen()).toContain(`${FOLDER}/manifest.jsonc`);
  // The same save as online, so a later push makes a version of it.
  await waitFor(() => expect(stored()).toMatch(LINKED));
});

it('says which file of the save this computer cannot have', async () => {
  leftOut = ['notes/a:b.txt'];
  const { user, save } = await openPlaces();
  await user.click(save);
  await looked();
  await waitFor(() => expect(document.querySelector('[data-sonner-toast]')).toHaveTextContent('could not take “notes/a:b.txt” from the save'));
  // It is not the same as the save online, so a later push must not become its newest version.
  expect(stored()).not.toMatch(LINKED);
  expect(screen.getByRole('button', { name: 'Close toast' })).toBeVisible();
});

it.each([['says that it can be the only copy', {}, ' This save can be the only copy of settings that are not on this computer.'], ['says that its file stays', { [PROFILE]: 'b-1' }, ' Its file on this computer stays.']])('asks before an online save goes, and %s', async (_, profileBackupIds, more) => {
  saveSettings({ ...loadSettings(), profileBackupIds });
  const { user } = await openPlaces();
  await user.click(within(screen.getByRole('region', { name: 'Endstate Cloud' })).getByRole('button', { name: 'About studio' }));
  await user.click(await screen.findByRole('button', { name: 'Delete it' }));
  expect(await screen.findByText(`All its online versions go, and you cannot get them back.${more}`)).toBeVisible();
});

it('says that a save goes from the yes to the end, and not to open it meanwhile', async () => {
  const { user } = await openPlaces();
  let goes = () => {};
  const end = new Promise<void>((resolve) => { goes = resolve; });
  engine.pause = (command, args) => (command === 'backup' && args[0] === 'delete' ? end : undefined);
  const place = () => within(screen.getByRole('region', { name: 'Endstate Cloud' }));
  await user.click(place().getByRole('button', { name: 'About studio' }));
  await user.click(await screen.findByRole('button', { name: 'Delete it' }));
  await screen.findByText('Delete studio?');
  expect(screen.queryByText('Deleting')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Delete it' }));
  expect(await screen.findByText('Deleting')).toBeVisible();
  await waitFor(() => expect(place().getByRole('button', { name: 'About studio' })).toBeVisible());
  expect(place().queryByRole('button', { name: /^studio/ })).toBeNull();
  goes();
  await waitFor(() => expect(place().queryByText('Deleting')).toBeNull());
  // The list is read again, and this service still has the save.
  expect(await place().findByRole('button', { name: /^studio/ })).toBeEnabled();
});

it('does not get it again while the same state is here', async () => {
  engine.files = [PROFILE, `${FOLDER}/manifest.jsonc`];
  const { user, save } = await openPlaces();
  await user.click(save);
  await looked();
  expect(pulls).toEqual([]);
  expect(seen()).toContain(`${FOLDER}/manifest.jsonc`);
});

it.each([
  ['the service refuses it', (): PullFault => ({ code: 'BACKEND_UNREACHABLE', message: 'connection reset' }), /reach/],
  ['nothing in it can be opened', (): PullFault => null, 'This save holds nothing that Endstate can open.'],
] as const)('stays at the places when %s, and says so', async (_when, fails, says) => {
  answersPull = fails;
  const { user, save } = await openPlaces();
  await user.click(save);
  await waitFor(() => expect(pulls).toHaveLength(1));
  await waitFor(() => expect(document.querySelector('[data-sonner-toast]')).toHaveTextContent(says));
  expect(within(await screen.findByRole('region', { name: 'Endstate Cloud' })).getByRole('button', { name: /^studio/ })).toBeVisible();
  expect(engine.runs).toEqual([]);
});

/** The save takes its time. `arrive` lets it come. */
function slowPull() {
  let arrive = () => {};
  const comes = new Promise<void>((resolve) => { arrive = resolve; });
  engine.pause = (command, args) => (command === 'backup' && args[0] === 'pull' ? comes : undefined);
  return { arrive };
}
const back = () => screen.getByTestId('setup-flow-back');
const getting = () => screen.findByRole('heading', { name: /^Getting “studio”/ });

it('lets the person go back while the save comes, and does not open it then', async () => {
  const { arrive } = slowPull();
  const { user, save } = await openPlaces();
  await user.click(save);
  await getting();
  expect(back()).toBeEnabled();
  await user.click(back());

  // It still comes, so no second one starts beside it. A save that is here opens all the same.
  expect(await screen.findByText('“studio” still comes to this computer. You find it here then.')).toBeVisible();
  const cloud = () => within(screen.getByRole('region', { name: 'Endstate Cloud' }));
  expect(cloud().queryByRole('button', { name: /^studio/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: /^fresh-pc/ }));
  await looked();
  expect(seen()).toContain(PROFILE);

  arrive();
  await user.click(back());
  await waitFor(() => expect(cloud().getByRole('button', { name: /^studio/ })).toBeVisible());
  expect(screen.queryByText(/still comes to this computer/)).toBeNull();
  expect(within(screen.getByRole('region', { name: 'This computer' })).getByRole('button', { name: /^studio/ })).toBeVisible();
  expect(pulls).toHaveLength(1);
  expect(engine.runs.filter((run) => run.join(' ').includes(FOLDER))).toEqual([]);
});

it('leaves the settings page open while the save comes, and has it ready afterwards', async () => {
  vi.stubGlobal('__APP_VERSION__', '1.0.0');
  const { arrive } = slowPull();
  const { user, save } = await openPlaces();
  await user.click(save);
  await getting();
  await user.click(screen.getByRole('button', { name: 'Settings' }));
  expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  expect(document.querySelector('[data-sonner-toast]')).toBeNull();
  await user.click(screen.getByRole('button', { name: /^Back/ }));
  // The person did not leave the save, so it opens when it is here.
  expect(await getting()).toBeVisible();
  arrive();
  await looked();
  expect(seen()).toContain(FOLDER);
});

it('does not open a save that comes after the person went back, and says that it is here', async () => {
  const { arrive } = slowPull();
  const { user, save } = await openPlaces();
  await user.click(save);
  await getting();
  await user.click(back());
  await screen.findByText(/still comes to this computer/);
  arrive();

  expect(await screen.findByText('“studio” is on this computer now')).toBeVisible();
  await new Promise((next) => { setTimeout(next, 50); });
  expect(engine.runs).toEqual([]);
  expect(screen.getByRole('heading', { name: 'Set up from what?' })).toBeVisible();
  // The word is for the page that the person sees when it comes, and not for the next visit.
  await user.click(within(screen.getByRole('region', { name: 'This computer' })).getByRole('button', { name: /^studio/ }));
  await looked();
  await user.click(back());
  expect(await screen.findByRole('heading', { name: 'Set up from what?' })).toBeVisible();
  expect(screen.queryByText(/is on this computer now/)).toBeNull();
});

it('shows the undo alone when the person asks for it while a save comes, and then says that the save is here', async () => {
  engine.capabilities = { ...engine.capabilities, commands: { ...engine.capabilities.commands, revert: { flags: ['--dry-run'] } } };
  const { arrive } = slowPull();
  const { user, save } = await openPlaces();
  await user.click(save);
  await getting();
  await user.keyboard('{Control>}k{/Control}');
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Undo changes/ }));

  expect(await screen.findByRole('heading', { name: 'Nothing to undo' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: /^Getting/ })).toBeNull();
  arrive();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  expect(await screen.findByText('“studio” is on this computer now')).toBeVisible();
  expect(engine.runs).toEqual([]);
});

it.each([
  ['a whole save', undefined, true, FOLDER],
  ['a whole save in a linked folder', undefined, true, FOLDER.replace('/test/profiles', '/disk/setups')],
  ['a save that lacks a file', ['notes/a:b.txt'], false, FOLDER],
] as const)('after a restore on the backup page links %s to its backup only when all of it came', async (_what, missing, isLinked, place) => {
  writtenTo = place;
  leftOut = missing && [...missing];
  vi.mocked(saveDialog).mockResolvedValue(FOLDER);
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await screen.findByTestId('intent-setup');
  await user.keyboard('{Control>}k{/Control}');
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Endstate Cloud|Backup/ }));
  await user.click(await screen.findByRole('button', { name: /^restore$/i }));
  await waitFor(() => expect(pulls).toHaveLength(1));
  await waitFor(() => expect(document.querySelector('[data-sonner-toast]')).toHaveTextContent('Profile restored to'));
  // The link is of the file that the list shows, and not of the folder that the engine wrote.
  if (isLinked) await waitFor(() => expect(stored()).toMatch(new RegExp(`"profileBackupIds":\\{"${FOLDER}/manifest.jsonc":"b-1"\\}`)));
  else expect(stored()).not.toMatch(LINKED);
});

it('takes the link away when a restore that lacks a file goes over a whole one in a linked folder', async () => {
  writtenTo = FOLDER.replace('/test/profiles', '/disk/setups');
  vi.mocked(saveDialog).mockResolvedValue(FOLDER);
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await screen.findByTestId('intent-setup');
  await user.keyboard('{Control>}k{/Control}');
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Endstate Cloud|Backup/ }));
  await user.click(await screen.findByRole('button', { name: /^restore$/i }));
  await waitFor(() => expect(stored()).toMatch(LINKED));

  leftOut = ['notes/a:b.txt'];
  await user.click(await screen.findByRole('button', { name: /^restore$/i }));
  await waitFor(() => expect(pulls).toHaveLength(2));
  await waitFor(() => expect(stored()).not.toMatch(LINKED));
});
