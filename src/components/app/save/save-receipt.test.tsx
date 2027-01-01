/** What the receipt says of logins that a person typed into a settings file: the engine saves some of these files as they are. */
import { afterEach, expect, it, vi } from 'vitest';
import type { KnownSave } from '@/lib/save-known';
import { answerOf, app, lost, module, written } from '@/test/save-answer';
import { cleanup, renderWithProviders, screen, userEvent, within } from '@/test/test-utils';
import { SaveReceipt } from './save-receipt';

const openExternal = vi.hoisted(() => vi.fn(async (_target: string) => {}));
vi.mock('@/lib/tauri-bridge', async (load) => ({ ...await load<typeof import('@/lib/tauri-bridge')>(), openExternal }));
afterEach(cleanup);

const show = (known: KnownSave) => renderWithProviders(
  <SaveReceipt fileName="example.zip" known={known} onLookAgain={vi.fn()} backup={null} onSaveAnother={vi.fn()} onDone={vi.fn()} />,
);
const save = (...of: Parameters<typeof answerOf>) => written(answerOf(...of), answerOf(...of));
const line = () => screen.queryByTestId('save-typed-logins');

it('says that a login in a settings file can be in the save, and leads to the list of the apps', async () => {
  show(save([app('Notes')], [module('Notes')]));
  expect(line()).toHaveTextContent('Keep the file private: a password or key in your settings can be in it Which apps?');
  await userEvent.click(screen.getByRole('button', { name: 'Which apps?' }));
  expect(openExternal).toHaveBeenCalledWith('https://github.com/substrate-systems/endstate/blob/main/docs/what-a-save-holds.md#what-can-still-hold-a-login');
});

it('says it also when only settings without an app are in the save', () => {
  show(save([], [module('Studio')]));
  expect(line()).toBeVisible();
});

it.each([
  ['has apps alone', save([app('Notes')])],
  ['has no file of the settings that it found', save([app('Notes')], [module('Notes', lost('not_readable'))])],
  ['has only settings of Windows, where nobody types a login', save([app('Notes')], [module('Taskbar', { id: 'windows-settings.taskbar' })])],
])('says nothing of it when the save %s', (_, known) => {
  show(known);
  expect(line()).toBeNull();
});

it('says nothing of it when the person left out all settings', () => {
  const look = answerOf([app('Notes')], [module('Notes')]);
  show(written(look, answerOf([app('Notes')], []), ['Settings of Notes']));
  expect(line()).toBeNull();
});

it('has no list that scrolls inside the page, however much there is to say', () => {
  const known = save([app('Notes')], [module('Notes', lost('not_readable'))]);
  const gone = Array.from({ length: 30 }, (_, i) => ({ key: `app:${i}`, name: `App ${i + 1}`, why: 'Endstate does not find it now' }));
  show({ ...known, gone });
  const receipt = screen.getByTestId('save-receipt');
  expect(within(screen.getByRole('region', { name: 'What this save may lack' })).getAllByRole('term')).toHaveLength(30);
  // The page around it scrolls, and nothing in it does.
  expect(receipt.querySelectorAll('[class*="overflow-y"], [class*="max-h-"]')).toHaveLength(0);
});

it('saved: says of the switch that the file stays as it is, and has no switch while its state is not known', () => {
  const dailySave = { on: false, busy: false, onChange: vi.fn() };
  const receipt = (on: boolean | null) => (
    <SaveReceipt fileName="example.zip" known={save([app('Notes')])} onLookAgain={vi.fn()} dailySave={{ ...dailySave, on }} backup={null} onSaveAnother={vi.fn()} onDone={vi.fn()} />
  );
  const { rerender } = renderWithProviders(receipt(false));
  expect(screen.getByRole('switch', { name: 'Keep it up to date' })).toHaveAccessibleDescription('Once a day, in the copy on this computer. This file stays as it is');
  rerender(receipt(null));
  expect(screen.queryByRole('switch')).toBeNull();
});

const FOUND = 'The saved settings of Notes have an address with a login in one file, at Notes/feeds.ini. Keep the save private, or take the login out there and save again.';
it.each<[string, Parameters<typeof answerOf>, RegExp]>([
  ['found in one file', [[app('Notes')], [module('Notes', { warnings: [FOUND] })]], /have an address with a login in one file/],
  ['found in some files', [[app('Notes')], [module('Notes', { warnings: [FOUND.replace('an address with a login in one file, at', 'addresses with a login in 3 files, the first at')] })]], /addresses with a login in 3 files/],
  ['not looked for', [[app('Notes')], [module('Notes')], { warnings: [{ code: 'earlier_settings_unchecked', message: 'The saved settings have an address with a login in one file for Home Manager.' }] }], /Look at them before you give the save to anyone/],
  ['kept from before', [[app('Notes')], [module('Notes')], { warnings: [{ code: 'earlier_settings_kept', message: 'The save keeps earlier settings.', moduleId: 'apps.notes' }] }], /because they can hold a login/],
])('shows a login in the file without a press: %s', (_, of, says) => {
  show(save(...of));
  expect(within(screen.getByRole('region', { name: 'Logins in this file' })).getByText(says)).toBeVisible();
});

it('says on the page that settings of an app stay on this computer', () => {
  show(save([app('Notes'), app('Mail')], [module('Notes'), module('Mail', lost('withheld'))]));
  expect(screen.getByTestId('save-never-in')).toHaveTextContent('app licences, and settings of 1 app that stay on this computer What else?');
});
