/** The page that asks for a password: when it comes, what it does with the name, and what never leaves it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { holdCaptures } = vi.hoisted(() => ({ holdCaptures: vi.fn(async (_paths: readonly (string | undefined)[]) => {}) }));
vi.mock('@/lib/captures', () => ({ holdCaptures }));
import { failureOf, LockedSaveFailed } from '../../../lib/locked-save';
import { answerOf, app, module } from '../../../test/save-answer';
import { capture, closeCard, openApp, openSave, rested, saveButton, saveNow } from '../../../test/save-flow';
import { act, fireEvent, screen, waitFor, within } from '../../../test/test-utils';
import { SaveFlow, type SaveFlowProps } from './save-flow';

const FOLDER = 'C:\\Users\\example\\Documents\\Endstate\\Profiles\\';
const PASSWORD = 'seven quiet lamps, invented';
const TITLE = 'Lock the file with a password';
type Target = Parameters<SaveFlowProps['onSaveToFile']>[1];

/** A chosen place that writes what it is asked for, and says so. */
const writes = () => vi.fn<SaveFlowProps['onSaveToFile']>(async (_, { fileName, password }) => ({ saved: true, path: FOLDER + fileName, onThisDisk: true, ...(password !== undefined && { locked: true }) }));
const open = async (more: Partial<SaveFlowProps> = {}) => {
  const onSaveToFile = (more.onSaveToFile as ReturnType<typeof writes> | undefined) ?? writes();
  const onPasswordChoice = vi.fn();
  const view = await openSave({ canLock: true, onPasswordChoice, ...more, onSaveToFile });
  fireEvent.change(screen.getByRole('textbox', { name: 'Name of the file' }), { target: { value: 'desk' } });
  return { ...view, onSaveToFile, onPasswordChoice, target: (at = 0) => onSaveToFile.mock.calls[at][1] as Target };
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const page = () => screen.findByRole('heading', { level: 1, name: TITLE });
const toPage = async () => { fireEvent.click(saveButton()); await page(); };
const first = () => screen.getByLabelText('Password') as HTMLInputElement;
const second = () => screen.getByLabelText('Type it again') as HTMLInputElement;
const type = (one: string, two = one) => { fireEvent.change(first(), { target: { value: one } }); fireEvent.change(second(), { target: { value: two } }); };
const lock = () => { type(PASSWORD); press('Lock and save'); };
const saved = (name: RegExp | string = /^Saved/) => screen.findByRole('heading', { level: 1, name });
const choose = (place: RegExp) => { press(/^to/); press(place); };
const describedBy = (field: HTMLElement) => document.getElementById(field.getAttribute('aria-describedby') ?? '');
const withLogin = (...names: string[]) => capture({ privateContent: names.map((name) => ({ moduleId: `apps.${name.toLowerCase()}`, displayName: name, reason: 'login_found' as const })) });
const cloud = () => ({ hostedBackupSupported: true, hostedBackupSignedIn: true, hostedBackupSubscriptionStatus: 'active' as const, onOpenHostedBackup: vi.fn(), onPushToHostedBackup: vi.fn().mockResolvedValue(true) });

describe('when the page comes', () => {
  it('save-password: comes after Save, and before anything is written', async () => {
    const { onSaveToFile } = await open();
    await toPage();
    expect(onSaveToFile).not.toHaveBeenCalled();
    expect(screen.getByTestId('save-lock')).toHaveTextContent('Without one, anyone who gets the file can read the settings of 2 apps');
    press('Save without a password');
    await saved('Saved');
    expect(onSaveToFile).toHaveBeenCalledOnce();
  });

  it('never comes without an engine that can lock, and nothing says that a password is possible', async () => {
    const { target } = await open({ canLock: false, savesWithoutPassword: true });
    expect(screen.getByTestId('save-flow')).not.toHaveTextContent(/password/i);
    await saveNow();
    expect(target()).toEqual({ fileName: 'desk.endstate', place: 'folder' });
  });

  it('never comes for a file that the engine cannot lock', async () => {
    await open({ onStartCapture: vi.fn().mockResolvedValue(capture({ outputFormat: undefined, outputPath: undefined })) });
    await saveNow();
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('never comes for Endstate Cloud', async () => {
    const online = cloud();
    await open(online);
    choose(/^Endstate Cloud/);
    await saveNow();
    expect(online.onPushToHostedBackup).toHaveBeenCalledWith('C:\\cache\\capture.endstate');
  });

  it('save-password-apps: says only what Endstate knows of a login', async () => {
    await open({ onStartCapture: vi.fn().mockResolvedValue(capture({ privateContent: [{ moduleId: 'apps.mail', displayName: 'Mail', reason: 'can_hold_login' }] })) });
    await toPage();
    press('Is a login in it?');
    const card = within(screen.getByRole('dialog', { name: 'Is a login in it?' }));
    expect(card.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Endstate cannot tell for 1 appMail. People often type a login into it',
      'None found in the other 1Endstate looked, but cannot find every kind',
    ]);
  });

  it('asks about the list of apps when no app has settings', async () => {
    await open({ onStartCapture: vi.fn().mockResolvedValue(capture(answerOf([app('Notes')]))) });
    await toPage();
    expect(screen.getByText(/anyone who gets the file can read the list of your apps$/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Is a login in it?' })).toBeNull();
  });

  it.each([
    ['both', [module('Notes')], ['vscode', 'npm'], 'the settings of 1 app and the names of your extensions and tools'],
    ['one kind', [module('Notes')], ['npm'], 'the settings of 1 app and the names of your tools'],
    ['no settings', [], ['vscode', 'npm'], 'the list of your apps, extensions and tools'],
  ])('names the extensions and tools that are in the save: %s', async (_, modules, kinds, words) => {
    await open({ onStartCapture: vi.fn().mockResolvedValue(capture({
      ...answerOf([app('Notes')], modules), additions: kinds.map((kind) => ({ kind, name: `example-${kind}`, version: '1.0.0', source: kind })),
    })) });
    await toPage();
    expect(screen.getByTestId('save-lock')).toHaveTextContent(`Without one, anyone who gets the file can read ${words}`);
  });
});

describe('a no', () => {
  it('is remembered for this computer, and a yes takes it back', async () => {
    const { onPasswordChoice } = await open({ isFolderOnOwnDisk: true });
    await toPage();
    press('Save without a password');
    await saved('Saved');
    expect(onPasswordChoice.mock.calls).toEqual([[true]]);
    press('Back');
    await toPage();
    lock();
    await saved('Saved and locked');
    expect(onPasswordChoice.mock.calls).toEqual([[true], [false]]);
  });

  it('save-password-off: skips the page the next time, and says so with a way back', async () => {
    const { target } = await open({ savesWithoutPassword: true, isFolderOnOwnDisk: true });
    expect(screen.getByText('No password, as last time')).toBeVisible();
    press('Add a password');
    await page();
    press('Back');
    fireEvent.click(saveButton());
    await saved('Saved');
    expect(target()).not.toHaveProperty('password');
  });

  it('does not count for another place, where the page comes each time and nothing is remembered', async () => {
    const { onPasswordChoice, target } = await open({ savesWithoutPassword: true, isFolderOnOwnDisk: true, choosesFolder: true });
    choose(/^Another folder/);
    expect(screen.queryByText('No password, as last time')).toBeNull();
    await toPage();
    press('Save without a password');
    await saved('Saved');
    expect(target()).toMatchObject({ fileName: 'desk.endstate', place: 'elsewhere' });
    expect(onPasswordChoice).not.toHaveBeenCalled();
  });

  it('does not count for a folder that is not known to be on the own disk, and is not remembered there', async () => {
    const { onPasswordChoice } = await open({ savesWithoutPassword: true });
    expect(screen.queryByText('No password, as last time')).toBeNull();
    await toPage();
    press('Save without a password');
    await saved('Saved');
    expect(onPasswordChoice).not.toHaveBeenCalled();
  });

  it('does not count any more when the folder moves to one that is synced, also for a save that failed before', async () => {
    const onSaveToFile = writes();
    onSaveToFile.mockRejectedValueOnce(new Error('x'));
    const { rerender, props } = await open({ savesWithoutPassword: true, isFolderOnOwnDisk: true, onSaveToFile });
    fireEvent.click(saveButton());
    await screen.findByRole('button', { name: 'Try again' });
    rerender(<SaveFlow {...props} isFolderOnOwnDisk={false} />);
    press('Try again');
    await page();
    expect(onSaveToFile).toHaveBeenCalledOnce();
    press('Back');
    expect(screen.queryByText('No password, as last time')).toBeNull();
    await toPage();
  });

  it('does not count when a login was found', async () => {
    await open({ savesWithoutPassword: true, isFolderOnOwnDisk: true, onStartCapture: vi.fn().mockResolvedValue(withLogin('Notes')) });
    expect(screen.queryByText('No password, as last time')).toBeNull();
    await toPage();
    expect(screen.getByRole('region', { name: 'Endstate found a login' })).toHaveTextContent('NotesA web address with a login in it');
  });

  it('does not count for a login that came between the look and the save', async () => {
    const held = withLogin('Mail');
    const { onSaveToFile, target } = await open({ savesWithoutPassword: true, isFolderOnOwnDisk: true, onCaptureWithout: vi.fn().mockResolvedValue(held) });
    fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save its settings' }));
    closeCard();
    rested();
    await toPage();
    expect(onSaveToFile).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'Endstate found a login' })).toHaveTextContent('Mail');
    lock();
    await saved(/^Saved and locked/);
    // The file is the one that was looked through.
    expect(onSaveToFile.mock.calls[0][0].outputPath).toBe(held.outputPath);
    expect(target().password).toBe(PASSWORD);
  });
});

describe('save-password-login', () => {
  it('takes the settings out, and nothing is saved until the engine has looked again', async () => {
    let answers = (_: ReturnType<typeof capture>) => {};
    const onCaptureWithout = vi.fn(() => new Promise<ReturnType<typeof capture>>((resolve) => { answers = resolve; }));
    const { onSaveToFile } = await open({ onStartCapture: vi.fn().mockResolvedValue(withLogin('Notes')), onCaptureWithout });
    await toPage();
    type(PASSWORD);
    rested();
    press('Leave its settings out: Notes');
    await waitFor(() => expect(onCaptureWithout).toHaveBeenCalledWith(['apps.notes'], []));
    for (const name of ['Lock and save', 'Save without a password']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
      press(name);
    }
    expect(onSaveToFile).not.toHaveBeenCalled();
    const without = capture({ outputPath: 'C:\\cache\\second.endstate', configModules: capture().configModules!.filter(({ id }) => id !== 'apps.notes'), privateContent: [] });
    await act(async () => answers(without));
    expect(screen.queryByRole('region', { name: 'Endstate found a login' })).toBeNull();
    // What was typed is still there, and the second look is the file.
    expect(first()).toHaveValue(PASSWORD);
    press('Lock and save');
    await saved(/^Saved and locked/);
    expect(onCaptureWithout).toHaveBeenCalledOnce();
    expect(onSaveToFile.mock.calls[0][0]).toMatchObject({ outputPath: 'C:\\cache\\second.endstate', partial: true });
  });
});

describe('the name', () => {
  it('has its end only after the choice, and the folder is asked for that name alone', async () => {
    const onIsTaken = vi.fn().mockResolvedValue(false);
    const { target } = await open({ onIsTaken });
    // Endstate asked for the name that it suggests. The person typed another one since.
    onIsTaken.mockClear();
    await toPage();
    expect(onIsTaken).not.toHaveBeenCalled();
    lock();
    await saved('Saved and locked');
    expect(onIsTaken.mock.calls).toEqual([['desk (locked).endstate']]);
    expect(target()).toMatchObject({ fileName: 'desk (locked).endstate', password: PASSWORD, replaces: false });
  });

  it('never says "locked" of a file without a password', async () => {
    const { target } = await open();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name of the file' }), { target: { value: 'desk (locked)' } });
    await toPage();
    press('Save without a password');
    await saved('Saved');
    expect(target().fileName).toBe('desk.endstate');
  });

  it('asks about a name that is there, and keeps what was typed when the person closes the question', async () => {
    const { onSaveToFile, target } = await open({ onIsTaken: vi.fn(async (name: string) => name === 'desk (locked).endstate') });
    await toPage();
    lock();
    const question = () => screen.findByRole('dialog', { name: 'desk (locked) is already there' });
    await question();
    press('Cancel');
    expect(first()).toHaveValue(PASSWORD);
    press('Lock and save');
    await question();
    press('Keep both');
    await saved('Saved and locked');
    expect(onSaveToFile).toHaveBeenCalledOnce();
    expect(target()).toMatchObject({ fileName: 'desk-2 (locked).endstate', replaces: false });
  });

  it('replaces a file only when the person says so', async () => {
    const { target } = await open({ onIsTaken: vi.fn().mockResolvedValue(true) });
    await toPage();
    lock();
    await screen.findByRole('dialog', { name: 'desk (locked) is already there' });
    press('Replace it');
    await saved('Saved and locked');
    expect(target()).toMatchObject({ fileName: 'desk (locked).endstate', replaces: true, password: PASSWORD });
  });

  it('asks as well when the engine finds the file there', async () => {
    const onSaveToFile = vi.fn<SaveFlowProps['onSaveToFile']>().mockRejectedValue(new LockedSaveFailed(failureOf('name-taken', 'x')));
    await open({ onSaveToFile });
    await toPage();
    lock();
    expect(await screen.findByRole('dialog', { name: 'desk (locked) is already there' })).toBeVisible();
  });

  it('keeps what was typed when the person closes the window of the system', async () => {
    await open({ choosesFolder: true, onSaveToFile: vi.fn().mockResolvedValue({ saved: false }) });
    choose(/^Another folder/);
    await toPage();
    lock();
    await page();
    expect(first()).toHaveValue(PASSWORD);
  });
});

describe('after a locked save', () => {
  it('copies the ordinary save online, and not the locked file', async () => {
    const online = cloud();
    await open(online);
    await toPage();
    lock();
    await saved('Saved and locked');
    press('Copy to Endstate Cloud');
    expect(online.onPushToHostedBackup.mock.calls).toEqual([['C:\\cache\\capture.endstate']]);
  });

  it('is never called locked when nobody said that it is', async () => {
    await open({ onSaveToFile: vi.fn(async (_, { fileName }) => ({ saved: true, path: FOLDER + fileName })) });
    await toPage();
    lock();
    expect(await screen.findByRole('heading', { level: 1, name: 'Your file was not saved' })).toBeVisible();
    expect(screen.queryByTestId('save-locked')).toBeNull();
  });

  it('asks again for a password when it saves again', async () => {
    await open();
    await toPage();
    lock();
    await saved(/^Saved and locked/);
    rested();
    press('Try again: Paint');
    await page();
    expect(first()).toHaveValue('');
  });
});

describe('save-locking', () => {
  it('shows the file with its name while the engine locks it, without a way back', async () => {
    await open({ onSaveToFile: vi.fn(async (_, { fileName, onLocking }) => { await onLocking!(FOLDER + fileName); return new Promise<never>(() => {}); }) });
    await toPage();
    lock();
    expect(await screen.findByRole('heading', { level: 1, name: 'Locking the file' }, { timeout: 5_000 })).toBeVisible();
    expect(screen.getByTestId('save-receipt-name')).toHaveTextContent('desk (locked).endstate');
    expect(screen.queryByTestId('save-flow-back')).toBeNull();
    // It is not locked yet.
    expect(screen.queryByTestId('save-locked')).toBeNull();
  });

  const noAnswer = () => new LockedSaveFailed(failureOf('no-answer', ''));
  const failsOnce = () => { const save = writes(); save.mockRejectedValueOnce(noAnswer()); return save; };
  const reason = () => screen.findByText('It stopped before the file was locked. Often there was too little free memory. Close other programs and try again');

  it('save-lock-failed: tries again with the same password', async () => {
    const { target } = await open({ onSaveToFile: failsOnce() });
    await toPage();
    lock();
    await reason();
    press('Try again');
    await saved('Saved and locked');
    expect([target(0).password, target(1).password]).toEqual([PASSWORD, PASSWORD]);
  });

  it('save-lock-failed: saves without one under a name that does not say "locked", and that is no answer for the next time', async () => {
    const { target, onPasswordChoice } = await open({ onSaveToFile: failsOnce() });
    await toPage();
    lock();
    await reason();
    press('Save without a password');
    await saved('Saved');
    expect(target(1)).toEqual({ fileName: 'desk.endstate', place: 'folder' });
    expect(onPasswordChoice).not.toHaveBeenCalledWith(true);
  });
});

describe('the fields', () => {
  it('save-password-short, save-password-differ: a press too early leads to the field that needs something, with the reason', async () => {
    const { onSaveToFile } = await open();
    await toPage();
    const go = screen.getByRole('button', { name: 'Lock and save' });
    const presses = (field: HTMLElement, words: string) => {
      expect(go).toBeEnabled();
      fireEvent.click(go);
      expect(field).toHaveFocus();
      expect(field).toBeInvalid();
      expect(describedBy(field)).toHaveTextContent(words);
      expect(screen.getByRole('alert')).toBe(describedBy(field));
    };
    expect(describedBy(first())).toHaveTextContent('12 characters or more');
    expect(screen.queryByRole('alert')).toBeNull();
    presses(first(), 'Type at least 12 characters');
    type('seven lam', '');
    expect(screen.queryByRole('alert')).toBeNull();
    presses(first(), '3 more characters needed');
    type('seven lamp\tsss', '');
    presses(first(), 'A tab or a line break cannot be in it');
    type(PASSWORD, '');
    expect(describedBy(first())).toHaveTextContent('Long enough');
    presses(second(), 'Not the same as the first one');
    expect(onSaveToFile).not.toHaveBeenCalled();
    type(PASSWORD);
    expect(describedBy(second())).toHaveTextContent('The same');
    fireEvent.click(go);
    await saved('Saved and locked');
  });

  it('shows what is typed only while the person wants it', async () => {
    await open();
    await toPage();
    const show = screen.getByRole('button', { name: 'Show the password' });
    expect([first().type, second().type, show.getAttribute('aria-pressed')]).toEqual(['password', 'password', 'false']);
    fireEvent.click(show);
    expect([first().type, second().type, show.getAttribute('aria-pressed')]).toEqual(['text', 'text', 'true']);
  });
});

describe('the password', () => {
  const said: unknown[][] = [];
  beforeEach(() => { said.length = 0; for (const name of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, name).mockImplementation((...args) => { said.push(args); }); });
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

  it('is in no setting, log, address or error, also when the save fails', async () => {
    const { target } = await open({ onSaveToFile: vi.fn<SaveFlowProps['onSaveToFile']>().mockRejectedValue(new LockedSaveFailed(failureOf('other', 'The engine says no.'))) });
    await toPage();
    lock();
    await screen.findByText('The engine says no');
    expect(target().password).toBe(PASSWORD);
    const kept = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, window.location.href, document.title, said.map((args) => args.map(String))]);
    expect(kept).not.toContain('quiet lamps');
    expect(document.body.innerHTML).not.toContain('quiet lamps');
  });

  it('is gone when the person leaves the page, in each way', async () => {
    const { props, rerender } = await open();
    await toPage();
    type(PASSWORD);
    press('Back');
    await toPage();
    expect([first().value, second().value]).toEqual(['', '']);
    type(PASSWORD);
    // The screen stays mounted while the person is elsewhere.
    rerender(<SaveFlow {...props} open={false} />);
    rerender(<SaveFlow {...props} open />);
    expect([first().value, second().value]).toEqual(['', '']);
  });

  it('is asked for again after a failed save that the person left', async () => {
    const { props, rerender, onSaveToFile } = await open({ onSaveToFile: vi.fn<SaveFlowProps['onSaveToFile']>().mockRejectedValue(new LockedSaveFailed(failureOf('no-answer', ''))) });
    await toPage();
    lock();
    await screen.findByText(/too little free memory/);
    rerender(<SaveFlow {...props} open={false} />);
    rerender(<SaveFlow {...props} open />);
    press('Try again');
    await page();
    expect(first()).toHaveValue('');
    expect(onSaveToFile).toHaveBeenCalledOnce();
  });
});

it('counts the settings that the person left out in no sentence about logins', async () => {
  await open({ onStartCapture: vi.fn().mockResolvedValue(capture({
    ...answerOf([app('Notes'), app('Mail')], [module('Notes'), module('Mail')]),
    privateContent: [{ moduleId: 'apps.notes', displayName: 'Notes', reason: 'login_found' }],
  })) });
  fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save its settings' }));
  closeCard();
  await toPage();
  expect(screen.queryByRole('region', { name: 'Endstate found a login' })).toBeNull();
  expect(screen.getByTestId('save-lock')).toHaveTextContent('can read the settings of 1 app');
});

describe('the captures that the page holds', () => {
  const holds = () => holdCaptures.mock.calls[holdCaptures.mock.calls.length - 1][0].filter((path) => path !== undefined);
  const numbered = () => { let number = 0; return vi.fn(async () => capture({ outputPath: `/cache/capture_${++number}.endstate`, ...(number > 1 && { partial: true }) })); };

  it('are the look until the person leaves, also after a save and after a lock that failed', async () => {
    const onSaveToFile = writes();
    onSaveToFile.mockRejectedValueOnce(new LockedSaveFailed(failureOf('no-answer', '')));
    await open({ onSaveToFile, onStartCapture: numbered() });
    await toPage();
    lock();
    await screen.findByRole('button', { name: 'Try again' });
    expect(new Set(holds())).toEqual(new Set(['/cache/capture_1.endstate']));
    press('Try again');
    await saved(/^Saved and locked/);
    press('Back');
    expect(new Set(holds())).toEqual(new Set(['/cache/capture_1.endstate']));
    press('Back');
    await waitFor(() => expect(holds()).toEqual([]));
  });

  it('are not the one of a choice that failed', async () => {
    const onSaveToFile = writes();
    onSaveToFile.mockRejectedValueOnce(new Error('x'));
    const all = numbered();
    await open({ onSaveToFile, onStartCapture: all, onCaptureWithout: all });
    fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save its settings' }));
    closeCard();
    rested();
    await toPage();
    press('Save without a password');
    await screen.findByRole('button', { name: 'Try again' });
    expect(onSaveToFile.mock.calls[0][0].outputPath).toBe('/cache/capture_2.endstate');
    expect(holds()).toEqual(['/cache/capture_1.endstate']);
  });

  it('go when the page goes', async () => {
    const { unmount } = await open({ onStartCapture: numbered() });
    unmount();
    expect(holds()).toEqual([]);
  });
});
