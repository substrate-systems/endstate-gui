/** The files that a setup writes itself, when the save does not have one of them: what the result says of it. */
import { afterEach, expect, it, vi } from 'vitest';
import { engine, finished, installSetup, looked, openSetup, ownSwitch, removeSetup, startButton, switchSettingsOn } from './test/setup-app';
import type { FileEnd } from './test/fake-setup-engine';
import { cleanup, screen, within } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const isOn = (one: HTMLElement) => one.getAttribute('aria-checked') === 'true';
const PLACE = '/home/user/demo.conf';
afterEach(() => { cleanup(); removeSetup(); });

/** Runs a setup with one app and one file of its own, which the person ticked. */
async function runWith(end: FileEnd) {
  installSetup({
    file: 'the same file',
    apps: [{ id: 'notes', ref: 'org.example.Notes', name: 'Notes', driver: 'flatpak', status: 'to_install' }],
    own: [{ type: 'copy', source: './demo.conf', target: PLACE }],
  });
  const user = await openSetup(App);
  await user.click(ownSwitch());
  await looked();
  engine.setup.files = { [PLACE]: end };
  await user.click(startButton());
  await finished();
  return user;
}

it('says of a file that the save does not have that it did not come back, also when the setup can go without it', async () => {
  await runWith('skipped_missing_source');
  expect(screen.getByText('“demo.conf” did not come back. The save does not have it. Use another save, or make a new one.')).toBeVisible();
  expect(screen.getByText(/Some settings did not come back/)).toBeVisible();
  expect(document.body).not.toHaveTextContent('all that you asked');
});

it('takes no reason from the words of the engine, and shows them behind the line', async () => {
  const user = await runWith('not_in_save');
  expect(screen.getByText('“demo.conf” did not come back. Endstate could not write it. Set up again to try once more. If that does not help, use another save.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: /^See them: “demo\.conf” did not come back/ }));
  expect(within(await screen.findByRole('dialog')).getByText('The saved setup does not include this required file')).toBeVisible();
});

it('says that all is done when the file came', async () => {
  await runWith('restored');
  expect(screen.getByText('The setup did all that you asked')).toBeVisible();
});

/** Two apps, the settings of one, and files of the setup itself at the places of its settings, in one of its folders. */
async function runBeside(own: string[], files: Record<string, FileEnd>) {
  const FILE = { type: 'copy', source: './configs/notes/notes.ini', target: '/home/user/.notes/notes.ini' };
  installSetup({
    file: 'the same file',
    apps: [{ id: 'notes', ref: 'org.example.Notes', name: 'Notes', driver: 'flatpak', status: 'to_install' }],
    modules: [{ id: 'apps.notes', name: 'Notes', owners: ['notes'], entries: [FILE] }],
    own: own.map((target) => ({ type: 'copy', source: `./own${target}`, target })),
    // The engine knows before the run which files it holds back.
    files: Object.fromEntries(Object.entries(files).filter(([, end]) => end === 'held')),
  });
  const user = await openSetup(App);
  await switchSettingsOn(user);
  if (!isOn(ownSwitch())) await user.click(ownSwitch());
  // The look had no files of the setup in it, so the tick brings one that says which of them stay out.
  await looked();
  engine.setup.files = files;
  return { user, run: async () => { await user.click(startButton()); await finished(); } };
}
const HELD = '/home/user/.notes/local.ini';
const STAYS_OUT = `“${HELD}” is left out, because the settings of an app go to the same place and come first. It stays in the setup.`;
const COME_FIRST = 'The settings of an app of this setup go to the same place, and they come first.';

it('says before the run that a file stays out where the settings of an app come first', async () => {
  await runBeside([HELD, PLACE], { [HELD]: 'held' });
  expect(screen.getByText(/“local\.ini” stays out, because the settings of an app go to the same place and come first/)).toBeVisible();
  expect(screen.getByText(STAYS_OUT)).toBeVisible();
  expect(document.body).not.toHaveTextContent('--restore-filter');
});

it('never calls a file that the engine held back one that it could not write, and gives no advice that cannot help', async () => {
  const { user, run } = await runBeside([HELD, PLACE], { [HELD]: 'held' });
  await run();
  expect(screen.getByText(`“local.ini” did not come back. ${COME_FIRST}`)).toBeVisible();
  // The line has the note, and the settings of the app came.
  expect(screen.queryByText(STAYS_OUT)).toBeNull();
  await user.click(screen.getByRole('button', { name: /^See them: “local\.ini” did not come back/ }));
  expect(await screen.findByRole('dialog')).toHaveTextContent(STAYS_OUT);
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'See them: What happened to the other settings' }));
  expect(await screen.findByRole('dialog')).toHaveTextContent('“notes.ini” came back');
  expect(document.body).not.toHaveTextContent(/could not write|another save|try once more|target_collision/);
});

it('tells of both files when the setup and the settings of an app have the same place', async () => {
  const both = '/home/user/.notes/notes.ini';
  const { user, run } = await runBeside([both], { [both]: 'held' });
  expect(screen.getByText(/It stays out, because the settings of an app go to the same place and come first/)).toBeVisible();
  await run();
  expect(screen.getByText(`“notes.ini” did not come back. ${COME_FIRST}`)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'See them: What happened to the other settings' }));
  expect(await screen.findByRole('dialog')).toHaveTextContent('Notes“notes.ini” came back');
});

it('keeps it apart from a file that failed, also when one line has both', async () => {
  const { user, run } = await runBeside([HELD, PLACE, '/home/user/.other/demo.conf'], { [HELD]: 'held', [PLACE]: 'failed', '/home/user/.other/demo.conf': 'skipped_missing_source' });
  await run();
  await user.click(screen.getByRole('button', { name: /^See them: Not everything came back: “local\.ini” and 2 others/ }));
  const dialog = await screen.findByRole('dialog');
  for (const text of [
    `“local.ini” did not come back. ${COME_FIRST}`,
    '“user/demo.conf” did not come back. Endstate could not write it. Set up again to try once more. If that does not help, use another save.',
    '“.other/demo.conf” did not come back. The save does not have it. Use another save, or make a new one.',
  ]) expect(within(dialog).getByText(text)).toBeVisible();
});
