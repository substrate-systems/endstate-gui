/** A save with the settings of several versions of an app: the choice before the run, and what the result says of it. */
import { afterEach, expect, it, vi } from 'vitest';
import { engine, finished, inSettings, installSetup, isRun, looked, openSetup, removeSetup, startButton, switchSettingsOn } from './test/setup-app';
import { folderOf, versionOf, type FakeVersions } from './test/fake-setup-engine';
import { cleanup, screen, within } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const SETTINGS = 'apps.notes';
const setupWith = (saved: string[], here: string[], more: Partial<FakeVersions> = {}, names = ['Notes']) => installSetup({
  apps: names.map((name) => ({ id: name.toLowerCase(), ref: `org.example.${name}`, name, driver: 'flatpak', status: 'to_install' })),
  modules: names.map((name) => ({ id: `apps.${name.toLowerCase()}`, name, owners: [name.toLowerCase()], versions: { saved, here, ...more } })),
});
afterEach(() => { cleanup(); removeSetup(); });

/** Opens the setup with its settings on. */
async function start() {
  const user = await openSetup(App);
  await switchSettingsOn(user);
  return user;
}
/** The row of an app under "Left for you". */
const leftFor = (name: string) => within(screen.getByRole('region', { name: 'Left for you' })).getByText(name).closest('li')!;
const targetsOf = (args: string[]) => args.filter((_, at) => args[at - 1] === '--restore-target');

it('brings the saved version that the person chose, and says which one is still in the save', async () => {
  setupWith(['5.1', '4.2'], ['5.1']);
  const user = await start();
  expect(screen.getByText(/You can choose the version of the settings of Notes/)).toBeVisible();
  await inSettings(user, async (dialog) => {
    const field = within(dialog).getByRole('combobox', { name: 'Notes: Which saved version comes back?' });
    expect(field).toHaveTextContent('Version 5.1');
    await user.click(field);
    await user.click(screen.getByRole('option', { name: 'Version 4.2' }));
    await within(dialog).findByText(/The settings of version 4\.2 go into the folder of version 5\.1\. Some options may not carry over/);
    // The settings stand there once, with their tick.
    expect(within(dialog).getAllByText('Notes')).toHaveLength(1);
  });
  await looked();
  await user.click(startButton());
  await finished();
  const [run] = engine.runs.filter(isRun);
  expect(targetsOf(run)).toEqual([`${versionOf(SETTINGS, '4.2')}=${folderOf(SETTINGS, '5.1')}`]);
  expect(screen.queryByText(/did not come back/)).toBeNull();
  // Beside the count there is room for one more line, so both facts stand in its list.
  await user.click(screen.getByRole('button', { name: 'See them: Something to know about the settings of Notes' }));
  expect(within(await screen.findByRole('dialog')).getByRole('listitem')).toHaveTextContent('NotesThe settings of version 4.2 came back. Those of version 5.1 are still in the save.The settings of version 4.2 are in the folder of version 5.1. Some options may not carry over.');
  expect(document.body).not.toHaveTextContent('--restore-target');
});

it('says of two apps whose settings went into newer folders just that, and not that the save has several versions', async () => {
  setupWith(['5.1'], ['6.0'], {}, ['Notes', 'Mail']);
  const user = await start();
  await user.click(startButton());
  await finished();
  expect(screen.getByText('The settings of 2 apps are in a folder of another version. Some options may not carry over.')).toBeVisible();
  expect(document.body).not.toHaveTextContent(/several versions|Not all of it is done|did not come back/);
  await user.click(screen.getByRole('button', { name: /^See them: The settings of 2 apps are in a folder/ }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Notes', 'Mail'].map((name) => `${name}The settings of version 5.1 are in the folder of version 6.0. Some options may not carry over.`));
});

it('shows what the engine advises for settings that came into an older folder, and calls the run done', async () => {
  setupWith(['5.1'], ['4.2']);
  const user = await start();
  await user.click(startButton());
  await finished();
  expect(screen.getByText('The setup did all that you asked')).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Left for you' })).toBeNull();
  expect(screen.getByText('Notes: the settings of version 5.1 are in the folder of version 4.2. Some options may not carry over. If you use a newer version, start it once and close it. Then restore again.')).toBeVisible();
});

it('says that the save has several versions only of the apps of which it does', async () => {
  setupWith(['5.1', '4.2'], ['5.1'], {}, ['Notes', 'Mail']);
  const user = await start();
  await user.click(startButton());
  await finished();
  expect(screen.getByText('2 apps have several versions of their settings')).toBeVisible();
  expect(document.body).not.toHaveTextContent('Some options may not carry over');
});

it('writes nothing into an older folder when the installed version was never started, and says what to do', async () => {
  setupWith(['5.1'], ['4.2'], { installed: '6.0.3' });
  const user = await start();
  await inSettings(user, (dialog) => {
    expect(dialog).toHaveTextContent('Version 6.0.3 is installed and has no folder for its settings yet. Start it once, then set up again.');
  });
  await user.click(startButton());
  await finished();
  expect(targetsOf(engine.runs.filter(isRun)[0])).toEqual([]);
  expect(leftFor('Notes')).toHaveTextContent('NotesOpen it once and close it. Then put its settings inPut settings in');
});

it('says to choose first when no version goes anywhere by itself, and names what stayed out', async () => {
  setupWith(['5.1'], ['7.0', '6.0']);
  const user = await start();
  expect(screen.getByText(/Choose a version for Notes, or its settings stay as they are/)).toBeVisible();
  await user.click(startButton());
  await finished();
  expect(screen.getByText(/^Settings of Notes did not come back\. Several versions of the app are here\. Set up again and choose a version/)).toBeVisible();
});

it('says to start the app once when its settings have no place yet', async () => {
  setupWith(['5.1'], []);
  const user = await start();
  expect(screen.getByText('The settings of Notes wait for a start of the app. Start it once, then set up again')).toBeVisible();
  await inSettings(user, (dialog) => {
    expect(within(dialog).queryByRole('combobox')).toBeNull();
    expect(dialog).toHaveTextContent('Its settings can come back only after a start of the app. Start it once, then set up again.');
    expect(dialog).not.toHaveTextContent('endstate restore');
  });
  await user.click(startButton());
  await finished();
  expect(leftFor('Notes')).toHaveTextContent('NotesOpen it once and close it. Then put its settings inPut settings in');
});

const STARTS = { saved: ['5.1'], here: [] };
/** The folder of an earlier version takes its settings now, and the installed version was never started. */
const STARTS_IN_PART = { saved: ['5.1', '4.2'], here: ['4.2'], installed: '6.0.3' };
const COMES = { saved: ['5.1'], here: ['5.1'] };

/** A whole sentence of the text beside a switch. What waits and what to do about it stand in one text there. */
const sentence = (text: string | RegExp) => (typeof text === 'string' ? new RegExp(`(^|\\. )${text}(\\. |$)`) : text);

it.each([
  { of: 'the only one', notes: STARTS, line: 'The settings of Notes wait for a start of the app', note: 'Start it once, then set up again', heading: 'Every app is already here', button: null },
  { of: 'both', notes: STARTS, mail: STARTS, line: 'The settings of Notes and Mail wait for a start of these apps', note: 'Start them once, then set up again', heading: 'Every app is already here', button: null },
  { of: 'one of two', notes: STARTS, mail: COMES, line: 'Bring back the settings of 1 app', note: /^The settings of Notes wait for a start of the app\. Start it once, then set up again\. /, heading: 'The settings of 1 app are ready', button: 'Bring back the settings' },
  { of: 'a part of the only one', notes: STARTS_IN_PART, line: 'Some settings of Notes wait for a start of the app', note: /\. Start it once, then set up again\. The others come along now\. /, heading: 'Some settings of Notes are ready', button: 'Bring back some settings' },
  { of: 'a part of one of two', notes: STARTS_IN_PART, mail: COMES, line: 'Bring back the settings of 1 app', note: /^Some settings of Notes wait for a start of the app\. Start it once, then set up again\. /, heading: 'The settings of 1 app are ready', button: 'Bring back the settings' },
])('counts no settings that wait for the first start of their app: $of', async ({ notes, mail, line, note, heading, button }) => {
  const of = [['Notes', notes], ...(mail ? [['Mail', mail]] : [])] as Array<[string, FakeVersions]>;
  installSetup({
    apps: of.map(([name]) => ({ id: name.toLowerCase(), ref: `org.example.${name}`, name, driver: 'flatpak', status: 'present' })),
    modules: of.map(([name, versions]) => ({ id: `apps.${name.toLowerCase()}`, name, owners: [name.toLowerCase()], versions })),
  });
  await start();
  expect(screen.getByText(sentence(line))).toBeVisible();
  expect(screen.getByText(sentence(note))).toBeVisible();
  expect(screen.getByRole('heading', { name: heading })).toBeVisible();
  if (button) expect(startButton()).toHaveAccessibleName(button);
  else expect(screen.queryByRole('button', { name: /^Bring back|^Install/ })).toBeNull();
});

// The engine has a row for each plain file, and one word for all those of an app.
const FILE = (name: string) => ({ type: 'copy', source: `configs/${name}/words.dic`, target: `/home/user/.config/${name}/words.dic` });
const waitsFor = (name: string, ...parts: Array<'files' | 'preferences'>) => ({
  id: `apps.${name.toLowerCase()}`, name, owners: [name.toLowerCase()], start: parts.includes('preferences') ? 'all' as const : 'files' as const, entries: parts.includes('files') ? [FILE(name.toLowerCase())] : [],
  ...(parts.includes('preferences') ? { settings: [{ id: 'autosave.minutes' }] } : {}),
});
const COMES_PLAIN = { id: 'apps.mail', name: 'Mail', owners: ['mail'], entries: [FILE('mail')] };
const START_ONCE = 'Start it once, then set up again';

it('sends the person back to installation when the app whose files need a first start failed to install', async () => {
  installSetup({
    apps: [{ id: 'notes', ref: 'org.example.Notes', name: 'Notes', driver: 'flatpak', status: 'to_install' }],
    modules: [waitsFor('Notes', 'files')],
    ends: { notes: { status: 'failed', reason: 'install_failed' } },
  });
  const user = await start();
  await user.click(startButton());
  await finished();
  // One row for the app, which brings both. Its settings are no second thing to do.
  expect(within(screen.getByRole('region', { name: 'Left for you' })).getAllByRole('listitem')).toEqual([leftFor('Notes')]);
  expect(screen.getByRole('button', { name: 'Try again: Notes' })).toBeEnabled();
  expect(screen.queryByText(/did not come back/)).toBeNull();
  expect(screen.queryByText(/start it once/i)).toBeNull();
});

it('gives retry advice when a started app is here but its settings have no matching place', async () => {
  installSetup({
    apps: [
      { id: 'notes', ref: 'org.example.Notes', name: 'Notes', driver: 'flatpak', status: 'present' },
      { id: 'mail', ref: 'org.example.Mail', name: 'Mail', driver: 'flatpak', status: 'to_install' },
    ],
    modules: [{ id: SETTINGS, name: 'Notes', owners: ['notes'], versions: COMES, end: { status: 'skipped', reason: 'target_not_detected' } }],
    ends: { mail: { status: 'failed', reason: 'install_failed' } },
  });
  const user = await start();
  await user.click(startButton());
  await finished();
  expect(screen.getByText('Settings of Notes did not come back, because Endstate did not find where they go. Set up again to try once more.')).toBeVisible();
  expect(screen.queryByText(/start (it|that app) once/i)).toBeNull();
  await user.click(screen.getByRole('button', { name: /^Notes, / }));
  expect(await screen.findByRole('dialog', { name: 'Notes' })).toHaveTextContent('Did not come along');
});

it.each([
  { of: 'its files', modules: [waitsFor('Notes', 'files')], line: 'The settings of Notes wait for a start of the app', note: START_ONCE, button: null },
  { of: 'its preferences', modules: [waitsFor('Notes', 'preferences')], line: 'The settings of Notes wait for a start of the app', note: START_ONCE, button: null },
  { of: 'its files and its preferences', modules: [waitsFor('Notes', 'files', 'preferences')], line: 'The settings of Notes wait for a start of the app', note: START_ONCE, button: null },
  { of: 'its files, and its preferences come', modules: [{ ...waitsFor('Notes', 'files'), settings: [{ id: 'autosave.minutes' }] }], line: 'Some settings of Notes wait for a start of the app', note: /\. Start it once, then set up again\. The others come along now\. /, button: 'Bring back some settings' },
  { of: 'its files, and the files of another app come', modules: [waitsFor('Notes', 'files'), COMES_PLAIN], line: 'Bring back the settings of 1 app', note: /^The settings of Notes wait for a start of the app\. Start it once, then set up again\. /, button: 'Bring back the settings' },
])('counts no plain files and no preferences that wait for the first start of their app: $of', async ({ modules, line, note, button }) => {
  const setup = { apps: ['Notes', 'Mail'].map((name) => ({ id: name.toLowerCase(), ref: `org.example.${name}`, name, driver: 'flatpak', status: 'present' })), modules };
  installSetup(setup);
  const user = await start();
  expect(screen.getByText(sentence(line))).toBeVisible();
  expect(screen.getByText(sentence(note))).toBeVisible();
  // The line says it, so no note about the setup says it again.
  expect(document.body).not.toHaveTextContent('stay as they are');
  if (!button) return void expect(screen.queryByRole('button', { name: /^Bring back|^Install/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: button }));
  await finished();
  expect(leftFor('Notes')).toHaveTextContent(/NotesOpen it once and close it\. Then put (some of )?its settings inPut settings in$/);
});

it('says one time that the settings of an app that the run installs did not come back', async () => {
  installSetup({ apps: [{ id: 'notes', ref: 'org.example.Notes', name: 'Notes', driver: 'flatpak', status: 'to_install' }], modules: [waitsFor('Notes', 'files', 'preferences')] });
  const user = await start();
  await user.click(screen.getByRole('button', { name: 'Install 1 app' }));
  await finished();
  expect(leftFor('Notes')).toHaveTextContent('NotesOpen it once and close it. Then put its settings inPut settings in');
  expect(document.body).not.toHaveTextContent('stay as they are');
  expect(screen.queryByText(/things to know/)).toBeNull();
  // The engine checks the app, and has no word there about files that it did not write.
  await user.click(screen.getByRole('button', { name: 'Check it' }));
  expect(await screen.findByText('Everything that was checked is here')).toBeVisible();
}, 20_000);

it('says that everything that it checked is here when all settings came back', async () => {
  setupWith(['5.1'], ['5.1']);
  const user = await start();
  await user.click(startButton());
  await finished();
  await user.click(screen.getByRole('button', { name: 'Check it' }));
  expect(await screen.findByText('Everything that was checked is here')).toBeVisible();
});

it.each([
  { of: 'all of them', own: ['notes'], line: 'Files for the app that the setup calls “notes” wait for a start of the app', note: START_ONCE, button: null },
  { of: 'those of two apps', own: ['notes', 'mail'], line: 'Files for the apps that the setup calls “mail” and “notes” wait for a start of these apps', note: 'Start them once, then set up again', button: null },
  { of: 'some of them', own: ['notes', 'paint'], line: 'This setup writes 1 file itself', note: /\. Files for the app that the setup calls “notes” wait for a start of the app\. Start it once, then set up again\. /, button: 'Write the files' },
])('counts no files of the setup itself that wait for the first start of an app: $of', async ({ own, line, note, button }) => {
  installSetup({
    apps: [{ id: 'player', ref: 'org.example.Player', name: 'Player', driver: 'flatpak', status: 'present' }],
    own: own.map((name) => ({ ...FILE(name), claimedModule: `apps.${name}` })), ownStart: ['apps.notes', 'apps.mail'],
  });
  const user = await openSetup(App);
  await user.click(screen.getByRole('switch', { name: 'Write the files of the setup' }));
  await looked();
  expect(screen.getByText(sentence(line))).toBeVisible();
  expect(screen.getByText(sentence(note))).toBeVisible();
  if (button) expect(startButton()).toHaveAccessibleName(button);
  else expect(screen.queryByRole('button', { name: /^(Write|Check|Install|Bring) / })).toBeNull();
});

it.each([
  [['Paint'], 'Endstate could not check whether Paint is open. Restart the computer and leave Paint closed, then try again.'],
  [['Mail', 'Paint'], 'Endstate could not check whether Mail and Paint are open. Restart the computer and leave them closed, then try again.'],
])('says to restart the computer, and never to close the app first, when it cannot see whether %s is open', async (unseen, line) => {
  const names = ['Mail', 'Notes', 'Paint'];
  installSetup({
    apps: names.map((name) => ({ id: name.toLowerCase(), ref: `org.example.${name}`, name, driver: 'flatpak', status: 'to_install' })),
    modules: names.map((name) => ({ id: `apps.${name.toLowerCase()}`, name, owners: [name.toLowerCase()], ...(unseen.includes(name) && { fails: 'process_observation_failed' }) })),
  });
  const user = await start();
  expect(document.body).toHaveTextContent(line);
  expect(document.body).not.toHaveTextContent(/Close .* first/);
  expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
  await inSettings(user, (dialog) => {
    expect(within(dialog).getByRole('checkbox', { name: /^Paint.*Endstate could not check whether the app is open\. Restart the computer and leave the app closed, then try again/ })).toBeChecked();
    expect(dialog).not.toHaveTextContent(/Close .* first/);
  });
});

it('says at most two things about settings beside the switch, and all of them in the list', async () => {
  const names = ['Notes', 'Mail', 'Paint', 'Chat'];
  installSetup({
    apps: names.map((name) => ({ id: name.toLowerCase(), ref: `org.example.${name}`, name, driver: 'flatpak', status: 'to_install' })),
    modules: [{ versions: { saved: ['5.1'], here: ['7.0', '6.0'] } }, { versions: { saved: ['5.1'], here: [] } }, { open: true }, {}].map((more, at) => ({ id: `apps.${names[at].toLowerCase()}`, name: names[at], owners: [names[at].toLowerCase()], ...more })),
  });
  const user = await start();
  expect(screen.getByText(/^Something to know about the settings of 3 apps\. “See the settings” says what\./)).toBeVisible();
  expect(document.body).not.toHaveTextContent(/Choose a version for|first start|Close Paint first/);
  await inSettings(user, (dialog) => {
    for (const [name, says] of [['Notes', 'Choose a version, or they stay as they are'], ['Mail', 'Its settings can come back only after a start of the app. Start it once, then set up again'], ['Paint', 'Close Paint first, or they stay as they are']]) {
      expect(within(dialog).getByRole('checkbox', { name: new RegExp(`^${name}.*${says}`) })).toBeChecked();
    }
  });
});
