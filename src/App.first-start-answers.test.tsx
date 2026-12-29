/**
 * What the engine really says of saves whose app was never started: each look, run and check of `engine-answers/first-start.json`
 * is its own answer to the request that the app sends. Invented answers did not have these cases.
 */
import { afterEach, expect, it, vi } from 'vitest';
import answers from './test/engine-answers/first-start.json';
import { hashOf } from './test/fake-setup-engine';
import { finished, installSetup, looked, openSetup, removeSetup } from './test/setup-app';
import { cleanup, screen, within } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

type Recorded = { command: string; args: string[]; data: Record<string, unknown>; events: Array<Record<string, unknown>>; error: null };

afterEach(() => { cleanup(); removeSetup(); });

/** Every answer comes from the recording, and a request that it does not have fails the test. */
async function openRecorded(name: keyof typeof answers) {
  const setup = { apps: [] };
  const [{ args: [,,,,, hash] }] = answers[name];
  // The file on this invented computer has another hash than the recorded one.
  const recorded = JSON.parse(JSON.stringify(answers[name]).split(hash).join(hashOf(setup))) as Recorded[];
  const reply = (command: string, args: string[]) => {
    if (command !== 'apply' && command !== 'verify') return undefined;
    const said = recorded.find((one) => one.command === command && JSON.stringify(one.args) === JSON.stringify(args));
    if (!said) throw new Error(`Not recorded: ${command} ${args.join(' ')}`);
    return said;
  };
  installSetup(setup, { recorded: reply });
  return openSetup(App);
}
const turnOn = async (user: Awaited<ReturnType<typeof openRecorded>>, name: string | RegExp) => {
  await user.click(screen.getByRole('switch', { name }));
  await looked();
};
const START_ONCE = 'Start it once, then set up again';

it.each([
  { of: 'its plain files', app: 'Example Writer', check: 'Everything that was checked is here' },
  { of: 'its files and its preferences', app: 'LibreOffice', check: 'Checked, but 2 could not be looked at' },
  { of: 'its preferences', app: 'LibreOffice', check: 'Checked, but 2 could not be looked at' },
] as const)('says one time that an app was never started, and counts nothing that waits for it: $of', async ({ of, app, check }) => {
  const user = await openRecorded(of);
  await turnOn(user, /^Bring back /);
  expect(screen.getByText(`The settings of ${app} wait for a start of the app`)).toBeVisible();
  expect(screen.getByText(START_ONCE)).toBeVisible();
  expect(document.body).not.toHaveTextContent(/come along now|stay as they are|notes? about this setup/i);
  // The button and the title are about the app alone.
  await user.click(screen.getByRole('button', { name: 'Install 1 app' }));
  await finished();
  expect(screen.getByText(/^Open it once and close it\. Then put its settings in$/)).toBeVisible();
  expect(screen.getByRole('button', { name: `Put settings in: ${app}` })).toBeVisible();
  expect(document.body).not.toHaveTextContent(/did not come back/);
  expect(document.body).not.toHaveTextContent(/stay as they are|things to know/);

  await user.click(screen.getByRole('button', { name: 'Check it' }));
  expect(within(await screen.findByRole('region', { name: 'Check of this setup' })).getByText(check)).toBeVisible();
}, 20_000);

it('does not say that the setup writes files that wait for the first start of an app which only the save names', async () => {
  const user = await openRecorded('files of an app that only the save names');
  await turnOn(user, 'Write the files of the setup');
  expect(screen.getByText('Files for the app that the setup calls “example-writer” wait for a start of the app')).toBeVisible();
  expect(screen.getByText(START_ONCE)).toBeVisible();
  expect(document.body).not.toHaveTextContent(/This setup writes/);
  await user.click(screen.getByRole('button', { name: 'Install 1 app' }));
  await finished();
  expect(screen.getByText(/^Files for the app that the setup calls “example-writer” did not come back/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Check it' }));
  expect(await screen.findByText('Everything that was checked is here')).toBeVisible();
}, 20_000);
