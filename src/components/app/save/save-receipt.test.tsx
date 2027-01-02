/** What the page after a save says of the file: what is not in it, how it opens, and a login in it. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KnownSave } from '@/lib/save-known';
import { answerOf, app, lost, module, written } from '@/test/save-answer';
import { cleanup, fireEvent, renderWithProviders, screen, within } from '@/test/test-utils';
import { loginsIn } from '@/lib/save-logins';
import { SaveReceipt } from './save-receipt';

afterEach(cleanup);

type Props = Parameters<typeof SaveReceipt>[0];
const receipt = (known: KnownSave, more: Partial<Props> = {}) => (
  <SaveReceipt fileName="example.endstate" known={known} logins={loginsIn(known, [], true)} isFile onLookAgain={vi.fn()} backup={null} onDone={vi.fn()} {...more} />
);
const show = (known: KnownSave, more: Partial<Props> = {}) => renderWithProviders(receipt(known, more));
const save = (...of: Parameters<typeof answerOf>) => written(answerOf(...of), answerOf(...of));
const fact = (name: string) => screen.queryByText(name, { selector: 'dt' })?.parentElement ?? null;
const LOCK = { checksSkipIt: false };

describe('how the file opens', () => {
  const at = { place: 'folder', path: 'C:\\saves\\example (locked).endstate', onThisDisk: true } as const;
  const one = answerOf([app('Notes')], [module('Notes')]);

  it('says of a file without a password that anyone can read it, and has no lock', () => {
    show(written(one, one, [], at));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Saved$/);
    expect(fact('To open it')).toHaveTextContent('No password. Anyone who has it can read it');
    expect(screen.queryByTestId('save-locked')).toBeNull();
    expect(screen.getByTestId('save-whole')).toBeInTheDocument();
  });

  it.each([
    ['both kinds', ['vscode', 'npm'], 'it names your extensions and tools'],
    ['tools alone', ['uv'], 'it names your tools'],
    ['extensions alone', ['vscode'], 'it names your extensions'],
  ])('says that a readable file names what the person added, with %s, and says nothing of it in a locked one', (_, kinds, says) => {
    const look = { ...one, additions: kinds.map((kind) => ({ kind, name: `example-${kind}`, version: '1.0.0', source: kind })) };
    const { unmount } = show(written(look, look, [], at));
    expect(fact('To open it')?.textContent).toContain(`No password. Anyone who has it can read it. Keep it private: ${says}`);
    unmount();
    show(written(look, look, [], { ...at, locked: true }), { lock: LOCK });
    expect(screen.getByTestId('save-receipt')).not.toHaveTextContent('it names your');
  });

  it('saved-locked: says what a locked file needs, and to try it before the computer is wiped', () => {
    show(written(one, one, [], { ...at, locked: true }), { lock: LOCK });
    expect(screen.getByRole('heading', { level: 1, name: 'Saved and locked' })).toBeVisible();
    expect(screen.getByText(/Copy it off, and open it once on the other computer, before you wipe this one$/)).toBeVisible();
    expect(fact('To open it')).toHaveTextContent('The password, and Endstate 3.28 or newer');
    expect(screen.getByTestId('save-locked')).toBeInTheDocument();
    expect(screen.getByTestId('save-receipt-contents')).toHaveTextContent(/^1 app$/);
    expect([fact('Scheduled checks'), fact('Still there')]).toEqual([null, null]);
  });

  it('says that a locked file lacks something too', () => {
    const known = { ...written(one, one, [], { ...at, locked: true }), title: 'Saved and locked, but not everything', whole: false };
    show(known, { lock: LOCK });
    expect(screen.getByTestId('save-locked')).toBeInTheDocument();
    expect(screen.queryByTestId('save-whole')).toBeNull();
  });

  it('names the checks that cannot use it, and the file beside it that anyone can read', () => {
    const onShow = vi.fn();
    show(written(one, one, [], { ...at, locked: true }), { lock: { checksSkipIt: true, stillThere: { name: 'desk', more: 1, onShow } } });
    expect(fact('Scheduled checks')).toHaveTextContent('They do not use this file');
    expect(fact('Still there')).toHaveTextContent('desk and 1 more, without a password');
    fireEvent.click(screen.getByRole('button', { name: 'Show it' }));
    expect(onShow).toHaveBeenCalledOnce();
  });

  it('says nothing of it for a save that is only online', () => {
    show(save([app('Notes')]), { isFile: false });
    expect(fact('To open it')).toBeNull();
  });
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
  const withSwitch = (on: boolean | null) => receipt(save([app('Notes')]), { dailySave: { ...dailySave, on } });
  const { rerender } = renderWithProviders(withSwitch(false));
  expect(screen.getByRole('switch', { name: 'Keep it up to date' })).toHaveAccessibleDescription('Once a day, in the copy on this computer. This file stays as it is');
  rerender(withSwitch(null));
  expect(screen.queryByRole('switch')).toBeNull();
});

const FOUND = 'The saved settings of Notes have an address with a login in one file, at Notes/feeds.ini. Keep the save private, or take the login out there and save again.';
const HOME = 'The saved settings have an address with a login in one file for Home Manager.';
const UNCHECKED = { code: 'earlier_settings_unchecked', message: 'Endstate could not read them.', moduleId: 'apps.notes' } as const;
const logins: Array<[string, Parameters<typeof answerOf>, string, string]> = [
  ['found in the settings of an app', [[app('Notes')], [module('Notes', { warnings: [FOUND] })]], 'A login is in this file', 'NotesA web address with a login in itLeave its settings out'],
  ['found in files of no app', [[app('Notes')], [module('Notes')], { warnings: [{ code: 'earlier_settings_unchecked', message: HOME }] }], 'A login is in this file', 'example.endstateA web address with a login in itThe saved settings have an address with a login in one file for Home Manager'],
  ['not looked for', [[app('Notes')], [module('Notes')], { warnings: [UNCHECKED] }], 'Endstate could not look for logins', 'NotesEndstate could not read themShow them'],
  ['kept from before', [[app('Notes')], [module('Notes')], { warnings: [{ code: 'earlier_settings_kept', message: 'The save keeps earlier settings.', moduleId: 'apps.notes' }] }], 'Earlier settings are still in this file', 'NotesEndstate cannot tell whether a login is in themSave again'],
];
it.each(logins)('saved-login: shows it above the file without a press, and what to do: %s', (_, of, title, says) => {
  show(save(...of), { onLeaveOut: vi.fn(), onShowFile: vi.fn() });
  const box = screen.getByRole('region', { name: title });
  expect(within(box).getByRole('listitem').textContent).toContain(says);
  expect(within(box).queryByText('Technical details')).toBeNull();
  expect(box.compareDocumentPosition(screen.getByTestId('save-receipt-name')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
it.each(logins)('says nothing of a login in a locked file, which nobody reads without the password: %s', (_, of, title) => {
  show(save(...of), { lock: LOCK, onLeaveOut: vi.fn(), onShowFile: vi.fn() });
  expect(screen.queryByRole('region', { name: title })).toBeNull();
});

it('shows one login, and the others with a press', () => {
  const names = ['Notes', 'Mail', 'Music'];
  show(save(names.map((name) => app(name)), names.map((name) => module(name, { warnings: [FOUND.replace(/Notes/g, name)] }))), { onLeaveOut: vi.fn() });
  const box = within(screen.getByRole('region', { name: 'Logins of 3 apps are in this file' }));
  expect(box.getAllByRole('listitem')).toHaveLength(1);
  fireEvent.click(box.getByRole('button', { name: 'Show 2 more' }));
  expect(box.getAllByRole('listitem')).toHaveLength(3);
});

it('saved-not-in-it: says in one row what no save holds, and has the rest in a card with the reason of each app', () => {
  show(save([app('Notes'), app('Mail'), app('Player')], [module('Notes'), module('Mail', lost('withheld')), module('Player', lost('account_bound'))]));
  expect(fact('Not in it')).toHaveTextContent('Photos, documents, mail, settings of 2 apps, and more');
  fireEvent.click(screen.getByRole('button', { name: 'Full list' }));
  const card = within(screen.getByRole('dialog', { name: 'Not in the file' }));
  expect(card.getByText('Browser bookmarks and passwords')).toBeVisible();
  expect(card.getByText('Settings of 2 apps')).toBeVisible();
  expect(card.getByText('Player. These settings work only on this computer')).toBeVisible();
  // Another reason is not that one.
  expect(card.getByText(/^Mail\. /)).not.toHaveTextContent('only on this computer');
});
