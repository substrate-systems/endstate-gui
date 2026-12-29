/** Settings that can do harm on another computer: the sentence of the engine stands beside the app, before the setup and after it. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from './test/test-utils';
import type { ApplyAction, CommandWarning } from './types';

vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';
import { engine, finished, installSetup, isRun, openSetup, removeSetup, startButton, switchSettingsOn } from './test/setup-app';

const IDS = ['mirror', 'syncer', 'copier'];
const nameOf = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);
const app = (id: string): ApplyAction => ({ id, ref: `org.example.${id}`, name: nameOf(id), driver: 'flatpak', status: 'to_install' });
const sentenceOf = (id: string) => `Look at both folders of each pair in ${nameOf(id)} before you start a sync`;
const lookAt = (id: string): CommandWarning => ({ code: 'settings_need_a_look', moduleId: `apps.${id}`, message: `${sentenceOf(id)}.` });
const NOTE: CommandWarning = { code: 'something_else', message: 'Another thing to know about this setup' };

/** A setup with the settings of three apps, of which the engine has a word about some. */
function install(some: readonly string[], more: CommandWarning[] = []) {
  installSetup({ file: 'one', apps: [...IDS, 'reader'].map(app), modules: IDS.map((id) => ({ id: `apps.${id}`, name: nameOf(id), owners: [id] })) }, {
    alter: (command, _args, data) => (['plan', 'apply'].includes(command) && data ? { ...data, warnings: [...(data.warnings as CommandWarning[] ?? []), ...some.map(lookAt), ...more] } : data),
  });
}
const before = () => screen.queryByRole('region', { name: 'Left for you after the setup' });
const after = () => screen.queryByRole('region', { name: 'Left for you' });
const texts = (region: HTMLElement | null) => (region ? within(region).getAllByRole('listitem').map((row) => row.querySelector('.break-words')!.textContent) : []);
afterEach(() => { cleanup(); removeSetup(); });

it.each([0, 1, 3])('says each of %i sentences beside its app, before the setup and after it', async (count) => {
  const some = IDS.slice(0, count);
  install(some, [NOTE]);
  const user = await openSetup(App);
  // The settings are off, so none of them comes, and there is nothing to look at.
  expect(before()).toBeNull();
  await switchSettingsOn(user);
  expect(texts(before())).toEqual(some.map((id) => `${nameOf(id)}${sentenceOf(id)}`));
  // It hides behind no count of notes, and the others stay where they were.
  expect(document.body).not.toHaveTextContent(/notes about this setup/);
  expect(screen.getByText(NOTE.message)).toBeVisible();

  await user.click(startButton());
  await finished();
  expect(texts(after())).toEqual(some.map((id) => `${nameOf(id)}${sentenceOf(id)}`));
  expect(document.body).not.toHaveTextContent(/notes about this setup/);
  expect(screen.queryByRole('button', { name: /more for you$/ })).toBeNull();
  for (const id of some) expect(screen.getAllByText(sentenceOf(id))).toHaveLength(1);
});

it('says nothing about the settings of an app that the person turned off', async () => {
  install(['mirror', 'syncer']);
  const user = await openSetup(App);
  await switchSettingsOn(user);
  await user.click(screen.getByRole('button', { name: /^Mirror, / }));
  await user.click(await screen.findByRole('switch', { name: 'Bring its settings' }));
  await user.keyboard('{Escape}');
  await waitFor(() => expect(texts(before())).toEqual([`Syncer${sentenceOf('syncer')}`]));
});

it('keeps the sentence when a second try brings another app, and shows it in the list view too', async () => {
  install(['mirror', 'syncer', 'copier']);
  engine.setup.ends = { reader: { status: 'failed', reason: 'install_failed', message: 'exit code 7' } };
  const user = await openSetup(App);
  await switchSettingsOn(user);
  await user.click(startButton());
  await finished();
  // The app that failed waits behind a button. What can do harm does not.
  expect(texts(after())).toHaveLength(3);
  await user.click(screen.getByRole('button', { name: 'Show 1 more for you' }));
  engine.setup.ends = {};
  await user.click(screen.getByRole('button', { name: 'Try again: Reader' }));
  await waitFor(() => expect(engine.runs.filter(isRun)).toHaveLength(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again: Reader' })).toBeNull(), { timeout: 4000 });
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await user.click(await screen.findByRole('button', { name: 'List' }));
  expect(texts(after())).toEqual(IDS.map((id) => `${nameOf(id)}${sentenceOf(id)}`));
}, 20_000);
