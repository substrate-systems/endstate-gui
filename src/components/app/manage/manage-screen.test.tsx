import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { runEndstateStreaming } from '@/e2e/mock-engine';
import type { ManageScene } from '@/e2e/mock-manage';
import { whileComputerChanges } from '@/lib/computer-state';
import { HostOsContext } from '@/lib/host-os';
import { forgetKnownApps, rememberApps } from '@/lib/known-apps';
import type { AppSettings } from '@/settings';
import { ManageScreen, type ManageScreenProps } from './manage-screen';

const SAVE = 'C:/saves/example.zip';

beforeEach(() => {
  forgetKnownApps();
  (window as any).__ENDSTATE_MOCK_ENGINE__ = { runEndstateStreaming };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const key of ['__ENDSTATE_MOCK_ENGINE__', '__ENDSTATE_E2E_MANAGE__', '__endstate_e2e_release']) delete (window as any)[key];
});

const choose = (scene: ManageScene) => { (window as any).__ENDSTATE_E2E_MANAGE__ = scene; };
const release = () => act(async () => (window as any).__endstate_e2e_release());

const propsOf = (more: Partial<ManageScreenProps> = {}): ManageScreenProps => ({
  settings: {} as AppSettings, open: true, atStart: false, canLookForUpdates: true, canUpdate: false, keepsSaves: false, onRunning: vi.fn(), onRestarts: vi.fn(), save: SAVE, saveMark: '',
  dailyCheck: { on: false, busy: false, onChange: vi.fn() }, saveSwitch: null, onChecked: vi.fn(), history: false, onHistory: vi.fn(), onSave: vi.fn(), onBack: vi.fn(), ...more,
});

function open(scene: ManageScene, more: Partial<ManageScreenProps> = {}) {
  choose(scene);
  const props = propsOf(more);
  const { rerender } = renderWithProviders(<ManageScreen {...props} />);
  return { ...props, set: (later: Partial<ManageScreenProps>) => rerender(<ManageScreen {...props} {...later} />) };
}

/** Waits for the title. A search by role would read the style of each of the many tiles again and again. */
const heading = (text: string) => waitFor(() => {
  const title = document.querySelector('h1')!;
  expect(title.textContent).toBe(text);
  return title;
});
const apps = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-app]'));
const numberOf = (text: string) => {
  const count = Array.from(document.querySelectorAll('button')).find((button) => new RegExp(`^\\d+ ${text}$`).test(button.textContent!));
  return Number(count!.textContent!.match(/\d+/)![0]);
};

describe('the look, as a person sees it', () => {
  it('shows that it scans, then the apps while it looks for updates, then the answer', async () => {
    open('checking');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Finding your apps');
    await heading('Checking for updates');
    expect(screen.getByText('You can already click any app')).toBeInTheDocument();
    // Nobody has an answer yet, so there is no number of updates, and only what was not compared is "not checked".
    expect(numberOf('not checked')).toBe(3);
    expect(screen.queryByRole('button', { name: /can be updated/ })).not.toBeInTheDocument();
    await userEvent.click(apps()[0]);
    expect(within(screen.getByRole('dialog')).getByText('Checking')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await release();
    await heading('7 apps can be updated');
  });

  it('keeps a tool behind the apps from the first moment to the answer', async () => {
    const known = [
      { source: 'winget', ref: 'Example.Brush', name: 'Brush' },
      { source: 'winget', ref: 'Example.Codec', name: 'Codec Runtime', kind: 'tool' },
      { source: 'winget', ref: 'KB1234567', name: 'KB1234567' },
      { source: 'winget', ref: 'Example.Zebra', name: 'Zebra' },
    ];
    let answer = (_data: unknown) => {};
    (window as any).__ENDSTATE_MOCK_ENGINE__ = { runEndstateStreaming: (_settings: AppSettings, command: string) => new Promise((done) => {
      if (command === 'scan') answer = (data) => done({ success: true, exitCode: 0, stdout: '', stderr: '', envelope: { success: true, data, error: null } });
    }) };
    rememberApps(known.map(({ kind, ...app }) => ({ ...app, part: kind === 'tool' })));
    renderWithProviders(<ManageScreen {...propsOf({ save: '' })} />);
    const names = () => apps().map((tile) => known.find(({ name }) => tile.getAttribute('aria-label')?.startsWith(name))?.name);
    await waitFor(() => expect(names()).toEqual(['Brush', 'Zebra', 'Codec Runtime', 'KB1234567']));
    await act(async () => answer({ apps: known.map((app) => ({ ...app, installed: true })), sources: [{ source: 'winget', status: 'succeeded' }] }));
    await heading('Checking for updates');
    expect(names()).toEqual(['Brush', 'Zebra', 'Codec Runtime', 'KB1234567']);
  });

  it('says that it waits for another run of Endstate', async () => {
    open('waiting');
    expect(await screen.findByText('Waiting for another run of Endstate to finish')).toBeInTheDocument();
  });

  it('names the app that another run updates, and since when', async () => {
    open('waits_for_app');
    expect(await screen.findByText(/^Waiting for the update of “Cedar Notes”, running since \d\d:00 on 1 Jan 2025$/)).toBeInTheDocument();
    await release();
    await heading('7 apps can be updated');
  });

  it('says why no look is possible while an installer runs, with the one sentence for it', async () => {
    open('installer_in_the_way');
    await heading('Your apps could not be read');
    expect(screen.getByText(/^“Example Paint” is still being updated, since \d\d:00 on 1 Jan 2025\. A large app can take long\. If Windows asks for your yes or its installer shows a window, answer it there\.$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('gives the heading the focus when the screen opens', async () => {
    open('few');
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it.each<[ManageScene, string, string]>([
    ['scan_fails', 'Your apps could not be read', 'The list of installed apps could not be read'],
    ['other_shape', 'Your apps could not be read', 'Endstate cannot read the answer of its engine'],
  ])('shows no apps and no "nothing changed" when the scan has no answer: %s', async (scene, title, text) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    open(scene);
    await heading(title);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(apps()).toHaveLength(0);
    expect(screen.queryByText(/nothing changed|up to date/i)).not.toBeInTheDocument();
  });

  it('says so when there are no apps', async () => {
    open('none');
    await heading('No apps found');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'View' })).not.toBeInTheDocument();
  });

  it('speaks of one app in the singular', async () => {
    open('one');
    await heading('Everything is up to date');
    expect(screen.getByRole('button', { name: '1 as you saved it' })).toBeInTheDocument();
  });

  it('keeps all apps when one row is odd', async () => {
    open('odd_rows');
    await heading('No updates found');
    expect(apps()).toHaveLength(10);
    expect(numberOf('not checked')).toBe(1);
    expect(screen.getByText(/^No changes found since/)).toBeInTheDocument();
  });

  it('offers no update for the package managers that Endstate works with', async () => {
    const { onChecked } = open('package_managers');
    await heading('Nothing to update');
    expect(onChecked).toHaveBeenCalledWith(expect.objectContaining({ count: 0 }));
    await userEvent.click(screen.getByRole('button', { name: 'Chocolatey' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Endstate works with this app and does not update it here');
  });

  it('shows the time of the older of the two looks', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2031, 4, 20, 10, 5) });
    open('checking');
    await heading('Checking for updates');
    expect(screen.queryByText(/Checked at/)).not.toBeInTheDocument();
    vi.setSystemTime(new Date(2031, 4, 20, 10, 7));
    await release();
    expect(await screen.findByText(/^Checked at/)).toHaveTextContent('Checked at 10:05. Check again');
  });

  it('shows the last look with its time while it checks again', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2031, 4, 20, 10, 5) });
    open('scanning');
    await release();
    await heading('7 apps can be updated');
    vi.setSystemTime(new Date(2031, 4, 20, 10, 20));
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await heading('Checking again');
    expect(screen.getByText('You see what Endstate found at 10:05')).toBeInTheDocument();
    expect(apps().length).toBeGreaterThan(100);
    await release();
    await heading('7 apps can be updated');
    expect(await screen.findByText(/^Checked at/)).toHaveTextContent('Checked at 10:20.');
  });

  it.each(['apply', 'revert', 'rollback'])('says of the apps from before %s only what they are and from when, also when the look for updates still runs', async (command) => {
    const { set } = open('checking');
    await heading('Checking for updates');
    expect(apps().every((tile) => !tile.disabled)).toBe(true);
    set({ open: false });
    await act(async () => { await whileComputerChanges(command, [], async () => undefined); });
    set({ open: true });
    await heading('Finding your apps');
    expect(screen.getByTestId('manage-look')).toHaveTextContent(/^You see what Endstate found at \d\d:\d\d$/);
    expect(apps().length).toBeGreaterThan(0);
    // The name, and nothing about an update or a change.
    for (const tile of apps()) expect(tile).toBeDisabled();
    expect(apps().filter((tile) => tile.getAttribute('aria-label')!.includes(', '))).toHaveLength(0);
    expect(screen.queryByText(/since/)).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'How many' })).not.toBeInTheDocument();
    // The old look ends, and a new one begins.
    await release();
    await heading('Checking for updates');
    expect(apps().length).toBeGreaterThan(0);
  });

  it('shows several hundred apps', async () => {
    open('many');
    await heading('31 apps can be updated');
    expect(apps()).toHaveLength(401);
  });
});

describe('what nobody checked', () => {
  it('names the source that failed, and never says that all is up to date', async () => {
    open('source_fails');
    expect(await screen.findByTestId('manage-problem')).toHaveTextContent('Not checked for updates: Winget (could not reach its server). Check again');
    expect(numberOf('not checked')).toBeGreaterThan(50);
    expect(screen.queryByText(/up to date/i)).not.toBeInTheDocument();
  });

  it('keeps the apps when nobody could look for updates', async () => {
    const props = open('updates_fail');
    await heading('No answer about updates');
    expect(screen.getByText('The package managers could not be asked')).toBeInTheDocument();
    expect(screen.queryByTestId('manage-problem')).not.toBeInTheDocument();
    expect(numberOf('not checked')).toBeGreaterThan(50);
    expect(screen.getByRole('button', { name: 'Ask again' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /can be updated/ })).not.toBeInTheDocument();
    expect(props.onChecked).not.toHaveBeenCalled();
  });

  it('opens the apps that were not checked, and each card says what was not checked', async () => {
    open('usual');
    await heading('7 apps can be updated');
    const unchecked = numberOf('not checked');
    await userEvent.click(screen.getByRole('button', { name: `${unchecked} not checked` }));
    expect(apps().filter((tile) => !tile.disabled)).toHaveLength(unchecked);
    await heading(`${unchecked} apps not checked`);
    const cards: string[] = [];
    for (const tile of apps().filter((one) => !one.disabled)) {
      fireEvent.click(tile);
      cards.push(document.querySelector('[role=dialog]')!.textContent!);
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      await waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull());
    }
    expect(cards.filter((card) => !card.includes('Not checked'))).toEqual([]);
    expect(cards.some((card) => card.includes('Not checked against your save: '))).toBe(true);
    expect(cards.some((card) => card.includes('The same as in your save') && card.includes('Not checked: '))).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(apps().filter((tile) => tile.disabled)).toHaveLength(0);
  });

  it('says what Endstate does not look at', async () => {
    open('system_packages');
    expect(await screen.findByText('Endstate does not look for updates from dnf. 12 other packages of your system are not checked.')).toBeInTheDocument();
  });

  it('says on Linux that nobody counted the other packages of the system', async () => {
    choose('up_to_date');
    renderWithProviders(<HostOsContext.Provider value="linux"><ManageScreen {...propsOf()} /></HostOsContext.Provider>);
    await heading('No updates found');
    expect(screen.getByText(/Other packages of your system are not checked/)).toBeInTheDocument();
  });

  it('still shows the apps when the save cannot be read', async () => {
    const props = open('save_unreadable');
    await heading('7 apps can be updated');
    expect(screen.getByTestId('manage-problem')).toHaveTextContent('Your save could not be read: The saved setup was not found.');
    expect(screen.queryByRole('button', { name: /changed$/ })).not.toBeInTheDocument();
    expect(screen.getByText('Save again, and you also see what changes')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    await userEvent.click(screen.getByRole('button', { name: 'Changed' }));
    await heading('Your save could not be read');
    expect(screen.queryByText(/No save yet/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save this computer' }));
    expect(props.onSave).toHaveBeenCalled();
  });

  it('asks for a new save when the save is from an older Endstate, and names no other computer', async () => {
    open('older_save');
    expect(await screen.findByText('Your save is from an older Endstate. Save again to see changes.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/another computer/);
  });
});

describe('before and after the first save', () => {
  it('offers a save, and speaks of no changes and no daily check', async () => {
    const props = open('few', { save: '' });
    await heading('1 app can be updated');
    expect(screen.getByText('Save this computer, and you also see what changes')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /changed|as you saved|against your save/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save this computer' }));
    expect(props.onSave).toHaveBeenCalled();
  });

  it('has the switch of the daily check after a save, where the engine can run one', async () => {
    const onChange = vi.fn();
    open('few', { dailyCheck: { on: false, busy: false, onChange } });
    await userEvent.click(await screen.findByRole('switch', { name: 'Check once a day' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('has no switch where the engine cannot run a daily check', async () => {
    open('few', { dailyCheck: null });
    await heading('1 app can be updated');
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});

describe('the list', () => {
  it('has each app in one group, with numbers that add up, and says "Gone"', async () => {
    open('usual');
    await heading('7 apps can be updated');
    const total = apps().length;
    const changed = numberOf('changed');
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    const titles = screen.getAllByRole('heading', { level: 2 }).map((title) => title.textContent!);
    expect(titles.map((title) => title.replace(/, \d+$/, ''))).toEqual(['Can be updated', 'Other changes', 'Other apps', 'You update these by hand']);
    expect(titles.reduce((sum, title) => sum + Number(title.match(/\d+$/)![0]), 0)).toBe(total);
    expect(apps()).toHaveLength(total);
    expect(screen.getByText('Gone')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/missing/i);

    await userEvent.click(screen.getByRole('button', { name: 'Changed' }));
    expect(apps()).toHaveLength(changed);
    await userEvent.click(screen.getByRole('button', { name: 'By hand' }));
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('You update these by hand, 4');
  });

  it('finds an app, and says so when there is none', async () => {
    open('usual');
    await heading('7 apps can be updated');
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Find an app' }), 'willow');
    await heading('1 app found');
    expect(apps().map((cell) => cell.getAttribute('aria-label'))).toEqual(['Willow Clock, gone']);
    await userEvent.type(screen.getByRole('searchbox'), 'x');
    await heading('No app found');
    expect(apps()).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Clear the search' }));
    await heading('Your 108 apps');
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });
});

describe('the card of an app', () => {
  it('says what is known, and gives the focus back', async () => {
    open('usual');
    await heading('7 apps can be updated');
    const tile = screen.getByRole('button', { name: 'Birch Sheets, newer version' });
    tile.focus();
    await userEvent.keyboard('{Enter}');
    const card = await screen.findByRole('dialog', { name: 'Birch Sheets' });
    expect(card).toHaveTextContent(/Newer than on 1 Jan 2025: it was 0\.9\.4 in your save and is .+ now\./);
    expect(within(card).getAllByRole('button').map((button) => button.textContent)).toEqual(['Close']);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(tile).toHaveFocus());
  });

  it.each<[ManageScene, string, string]>([
    ['usual', '7 apps can be updated', 'Check again'],
    ['scan_fails', 'Your apps could not be read', 'Try again'],
  ])('gives the focus to the title when a new look takes the pressed button away, so that Escape still leaves (%s)', async (scene, title, button) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { onBack } = open(scene);
    await heading(title);
    await userEvent.click(screen.getByRole('button', { name: button }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('closes when a new look no longer has the app, and all apps can be used again', async () => {
    const { set } = open('usual');
    await heading('7 apps can be updated');
    await userEvent.click(screen.getByRole('button', { name: 'Willow Clock, gone' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    choose('up_to_date');
    set({ saveMark: '2' });
    await heading('Everything is up to date');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(apps().filter((tile) => tile.disabled)).toHaveLength(0);
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('closes when the person leaves, and stays closed when they come back', async () => {
    const { set } = open('usual');
    await heading('7 apps can be updated');
    await userEvent.click(screen.getByRole('button', { name: 'See them' }));
    await userEvent.click(screen.getByRole('button', { name: 'Willow Clock, gone' }));
    set({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // The dialog gives the focus back a moment after it closes.
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    set({ open: true });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await heading('7 apps can be updated');
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });
});

describe('more apps than fit', () => {
  /** Ten apps in a row of 40 pixels, in an area that shows three rows. jsdom has no layout of its own. */
  function layOut() {
    let scrolled = 0;
    const scroller = () => screen.getByRole('group', { name: 'Apps' });
    const rows = () => Math.ceil(apps().length / 10) * 40;
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => rows());
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => scrolled);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const i = apps().indexOf(this as HTMLButtonElement);
      return i < 0 ? new DOMRect(0, 0, 400, 120) : new DOMRect((i % 10) * 40, Math.floor(i / 10) * 40 - scrolled, 40, 40);
    });
    HTMLElement.prototype.scrollBy = function ({ top }: any) {
      scrolled = Math.min(scrolled + top, rows() - 120);
      // A browser tells of it after the handler of the press.
      setTimeout(() => act(() => { scroller().dispatchEvent(new Event('scroll')); }));
    } as any;
  }
  afterEach(() => { delete (HTMLElement.prototype as any).scrollBy; });

  it('leads to the rest, and is not there at the end', async () => {
    layOut();
    open('few');
    await heading('1 app can be updated');
    expect(screen.queryByRole('button', { name: 'More below' })).not.toBeInTheDocument();
    cleanup();

    open('up_to_date');
    await heading('Everything is up to date');
    expect(apps().length).toBeGreaterThan(30);
    const more = screen.getByRole('button', { name: 'More below' });
    apps()[0].focus();
    await userEvent.tab();
    expect(more).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    // The first app that was not in sight has the focus, because the button is gone.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'More below' })).not.toBeInTheDocument());
    expect(apps()[30]).toHaveFocus();
  });
});

describe('the keyboard', () => {
  it('has one stop for all apps, and moves between them with the arrow keys', async () => {
    open('few');
    await heading('1 app can be updated');
    expect(apps().filter((tile) => tile.tabIndex === 0)).toHaveLength(1);
    apps()[0].focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(apps()[1]).toHaveFocus();
    expect(apps().map((tile) => tile.tabIndex).indexOf(0)).toBe(1);
    await userEvent.keyboard('{End}');
    expect(apps().slice(-1)[0]).toHaveFocus();
  });

  it.each([['Icons', '7 apps can be updated'], ['List', 'Your 108 apps']])('stays on its app when the answer about updates moves it (%s)', async (view, title) => {
    open('checking');
    await heading('Checking for updates');
    await userEvent.click(screen.getByRole('button', { name: view }));
    const key = (app: HTMLElement) => app.dataset.app;
    // The app that comes first once the updates are known, and does not before.
    const before = apps().map(key);
    await release();
    await heading(title);
    const first = apps().map(key)[0];
    expect(before.indexOf(first)).toBeGreaterThan(0);
    cleanup();

    open('checking');
    await heading('Checking for updates');
    await userEvent.click(screen.getByRole('button', { name: view }));
    act(() => apps().find((app) => key(app) === first)!.focus());
    await release();
    await heading(title);
    expect(key(document.activeElement as HTMLElement)).toBe(first);
  });

  it('goes back step by step with Escape: the search, the group, the screen', async () => {
    const props = open('usual');
    await heading('7 apps can be updated');
    await userEvent.click(screen.getByRole('button', { name: 'See them' }));
    await heading('8 changes since 1 Jan 2025');
    await userEvent.type(screen.getByRole('searchbox'), 'w');
    await userEvent.keyboard('{Escape}');
    await heading('8 changes since 1 Jan 2025');
    await userEvent.keyboard('{Escape}');
    await heading('7 apps can be updated');
    expect(props.onBack).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });
});

it('has no button for anything that this screen cannot do yet', async () => {
  open('usual');
  await heading('7 apps can be updated');
  const names = () => screen.getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent ?? '');
  const forbidden = /^(update|remove|uninstall|install|reinstall|put back|save changes|pick|add|go back to|history)\b/i;
  expect(names().filter((name) => forbidden.test(name))).toEqual([]);
  await userEvent.click(screen.getByRole('button', { name: 'List' }));
  expect(names().filter((name) => forbidden.test(name) && name !== 'Updates')).toEqual([]);
});

it('keeps each program that a person saw during the look, also when the answer does not have it', async () => {
  const removed: string[] = [];
  const watch = new MutationObserver((changes) => changes.forEach(({ removedNodes }) => removedNodes.forEach((node) => {
    // A tile that gets another place is taken out and put back.
    if (node instanceof HTMLElement && node.dataset.app && !node.isConnected) removed.push(node.dataset.app);
  })));
  watch.observe(document.body, { childList: true, subtree: true });
  (window as any).__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateStreaming: async (settings: any, command: string, args: string[], onOutput: any, options: any) => {
      if (command === 'scan') {
        for (const name of ['Cedar Notes', 'Harbour Scanner']) options.onNdjsonEvent({ version: 1, runId: 'r', timestamp: 't', event: 'installed-app', name });
        await screen.findByText('Finding your apps');
        await waitFor(() => expect(document.querySelectorAll('[data-app]')).toHaveLength(2));
      }
      return runEndstateStreaming(settings, command, args, onOutput, options);
    },
  };
  try {
    open('usual');
    await heading('7 apps can be updated');
    expect(removed).toEqual([]);
    expect(screen.getAllByRole('button', { name: /^Cedar Notes/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /^Harbour Scanner/ }));
    expect(within(await screen.findByRole('dialog', { name: 'Harbour Scanner' })).getAllByText('Not checked')).not.toHaveLength(0);
  } finally {
    watch.disconnect();
  }
});
