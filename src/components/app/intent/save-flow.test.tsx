import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, userEvent, waitFor, within } from '../../../test/test-utils';
import { answerOf, app, module } from '../../../test/save-answer';
import { capture, captureOfMany, closeCard, looked, openApp, openSave, renderSave, rested, saveButton, saveNow } from '../../../test/save-flow';
import { EngineEnvelopeError } from '@/lib/engine-envelope-error';
import { forgetKnownApps, rememberApps } from '@/lib/known-apps';
import { SaveFlow } from './save-flow';

const never = () => new Promise<never>(() => {});
const heading = (name: string) => screen.getByRole('heading', { level: 1, name });
const legend = (name: RegExp) => screen.getByRole('button', { name });
const apps = () => Array.from(document.querySelectorAll<HTMLElement>('[data-app]'));
const tiles = () => apps().map((tile) => tile.getAttribute('aria-label'));
const looks = () => apps().map((tile) => tile.dataset.look);

// The app keeps the apps of its last look for the next one.
beforeEach(forgetKnownApps);

describe('opening Save', () => {
  it('starts one look without a press', async () => {
    const { props, rerender } = await openSave();
    expect(props.onStartCapture).toHaveBeenCalledTimes(1);
    rerender(<SaveFlow {...props} />);
    expect(props.onStartCapture).toHaveBeenCalledTimes(1);
    expect(heading('Save 3 apps')).toBeVisible();
  });

  it('does not look while the person is somewhere else', () => {
    const { props } = renderSave({ open: false });
    expect(props.onStartCapture).not.toHaveBeenCalled();
  });

  it('waits for the engine, and for another run', () => {
    const { props, rerender } = renderSave({ engineConnected: false });
    expect(props.onStartCapture).not.toHaveBeenCalled();
    rerender(<SaveFlow {...props} engineConnected isRunning />);
    expect(props.onStartCapture).not.toHaveBeenCalled();
    expect(screen.getByText('Another run has to finish first')).toBeVisible();
    rerender(<SaveFlow {...props} engineConnected />);
    expect(props.onStartCapture).toHaveBeenCalledTimes(1);
  });

  it('keeps a running look when the person leaves, and starts no second one on return', async () => {
    let finish!: (result: ReturnType<typeof capture>) => void;
    const onStartCapture = vi.fn(() => new Promise<ReturnType<typeof capture>>((resolve) => { finish = resolve; }));
    const { props, rerender } = renderSave({ onStartCapture });
    fireEvent.click(screen.getByTestId('save-flow-back'));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    rerender(<SaveFlow {...props} open={false} />);
    finish(capture());
    await waitFor(() => expect(saveButton()).toBeInTheDocument());
    rerender(<SaveFlow {...props} />);
    expect(onStartCapture).toHaveBeenCalledTimes(1);
  });

  it('looks again when the person asks for a new save elsewhere, and lets an open receipt go', async () => {
    const { props, rerender } = await openSave();
    await saveNow();
    expect(screen.getByTestId('save-receipt')).toBeVisible();
    rerender(<SaveFlow {...props} open={false} />);
    rested();
    rerender(<SaveFlow {...props} asked={1} />);
    expect(screen.queryByTestId('save-receipt')).toBeNull();
    await waitFor(() => expect(props.onStartCapture).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('heading', { level: 1, name: 'Save 3 apps' })).toBeVisible();
  });

  it('starts a new save without the search of the last one', async () => {
    const onStartCapture = vi.fn().mockResolvedValueOnce(captureOfMany()).mockImplementation(never);
    const { props, rerender } = await openSave({ onStartCapture });
    await userEvent.setup().type(screen.getByRole('searchbox', { name: 'Find an app' }), 'mail');
    expect(apps().some((tile) => tile.className.includes('opacity-20'))).toBe(true);
    rerender(<SaveFlow {...props} open={false} />);
    rested();
    rerender(<SaveFlow {...props} asked={1} />);
    await waitFor(() => expect(onStartCapture).toHaveBeenCalledTimes(2));
    expect(apps().some((tile) => tile.className.includes('opacity-20'))).toBe(false);
  });

  it('lets a look go that began before the person asked for a new save', async () => {
    const looks: Array<(result: ReturnType<typeof capture>) => void> = [];
    const onStartCapture = vi.fn(() => new Promise<ReturnType<typeof capture>>((resolve) => { looks.push(resolve); }));
    const { props, rerender } = renderSave({ onStartCapture });
    rerender(<SaveFlow {...props} open={false} />);
    rested();
    rerender(<SaveFlow {...props} asked={1} />);
    expect(onStartCapture).toHaveBeenCalledTimes(1);
    looks[0](capture());
    rested();
    await waitFor(() => expect(onStartCapture).toHaveBeenCalledTimes(2), { timeout: 8000 });
    // The apps of the last look stand there, and Save waits for the new one.
    expect(saveButton()).toBeDisabled();
    looks[1](capture());
    await waitFor(() => expect(saveButton()).toBeEnabled());
  }, 12_000);

  it('save-looking: shows the apps as the engine names them, and no number that it has not said', () => {
    const event = (app: string, name: string) => ({ app, name, action: 'present' });
    renderSave({ onStartCapture: vi.fn(never), liveAppEvents: [event('Example.Notes', 'Notes'), event('Example.Notes', 'Notes'), event('Example.Mail', 'Mail')] });
    expect(heading('Finding your apps')).toBeVisible();
    const counts = screen.getByRole('group', { name: 'In this save' });
    expect(counts).toHaveTextContent('2 found');
    expect(counts).not.toHaveTextContent('settings');
    expect(tiles()).toEqual(['Mail', 'Notes']);
  });

  it('has no frame while there is no app to put into it', () => {
    renderSave({ onStartCapture: vi.fn(never) });
    expect(heading('Finding your apps')).toBeVisible();
    expect(document.querySelector('[data-tray]')).toBeNull();
    expect(screen.queryByRole('group', { name: 'In this save' })).toBeNull();
  });

  it('save-looking-again: begins with the apps of the last look, says when that was, and lights up those that the engine names', () => {
    rememberApps([{ source: 'winget', ref: 'Example.Mail', name: 'Mail' }, { source: 'winget', ref: 'Example.Notes', name: 'Notes' }], new Date(2026, 0, 2, 15, 4).toISOString());
    const { props, rerender } = renderSave({ onStartCapture: vi.fn(never) });
    expect(tiles()).toEqual(['Mail', 'Notes']);
    expect(screen.getByText(/^You see what Endstate found at 15:04/)).toBeVisible();
    expect(looks()).toEqual(['wait', 'wait']);
    rerender(<SaveFlow {...props} liveAppEvents={[{ app: 'Example.Notes', name: 'Notes', action: 'present', driver: 'winget' }]} />);
    // The newest one has the ring.
    expect(looks()).toEqual(['wait', 'busy']);
    expect(screen.getByRole('group', { name: 'In this save' })).toHaveTextContent('1 found again');
    rerender(<SaveFlow {...props} liveAppEvents={[{ app: 'Example.Notes', name: 'Notes', action: 'present', driver: 'winget' }, { app: 'Example.Mail', name: 'Mail', action: 'present', driver: 'winget' }]} />);
    expect(looks()).toEqual(['busy', 'plain']);
    expect(screen.getByRole('group', { name: 'In this save' })).toHaveTextContent('2 found again');
  });

  it.each([
    ['a source failed', { discovery: { sources: [{ id: 'winget-list', state: 'failed' }] } }, ['Mail']],
    ['a warning says that a list was not read', { warnings: [{ code: 'inventory_union_skipped', message: '' }] }, ['Mail']],
    ['a list of settings was not read', { warnings: [{ code: 'settings_catalog_unavailable', message: '' }] }, ['Mail', 'Notes', 'Paint']],
    ['all answered', { discovery: { sources: [{ id: 'winget-list', state: 'succeeded' }] } }, ['Mail', 'Notes', 'Paint']],
  ])('keeps the apps for the next look when each place with apps answered: %s', async (_when, more, kept) => {
    rememberApps([{ source: 'winget', ref: 'Example.Mail', name: 'Mail' }]);
    const { unmount } = await openSave({ onStartCapture: vi.fn().mockResolvedValue(capture(more as Partial<ReturnType<typeof capture>>)) });
    unmount();
    renderSave({ onStartCapture: vi.fn(never) });
    expect(tiles().sort()).toEqual(kept);
  });

  it('says what went wrong, and looks again on request', async () => {
    const onStartCapture = vi.fn().mockRejectedValueOnce(new Error('winget is not available')).mockResolvedValue(capture());
    renderSave({ onStartCapture });
    expect(await screen.findByText('winget is not available')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await looked();
    expect(onStartCapture).toHaveBeenCalledTimes(2);
  });

  it('save-nothing: says that a computer has no apps, and offers no Save', async () => {
    renderSave({ onStartCapture: vi.fn().mockResolvedValue(capture(answerOf([]))) });
    expect(await screen.findByRole('heading', { name: 'No apps found' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Look again' })).toBeVisible();
  });
});

describe('the apps', () => {
  it('save: says how much the file will hold, and has its name, its place and the button', async () => {
    await openSave({ hostedBackupSupported: true, onOpenHostedBackup: vi.fn() });
    expect(heading('Save 3 apps')).toBeVisible();
    expect(screen.getByText('Click an app to see what is saved')).toBeVisible();
    const counts = screen.getByRole('group', { name: 'In this save' });
    for (const count of ['3 to save', '2 with settings', '1 Windows setting']) expect(counts).toHaveTextContent(count);
    expect(screen.getByRole('textbox', { name: 'Name of the file' })).not.toHaveValue('');
    expect(screen.getByRole('button', { name: /^to\s*This computer/ })).toBeVisible();
    expect(saveButton()).toBeEnabled();
  });

  it('says the state of an app in the name of its tile', async () => {
    await openSave();
    expect(screen.getByRole('button', { name: 'Notes, with settings' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Paint, settings missing' })).toBeVisible();
  });

  it('filters by a count, and lets go with Escape', async () => {
    await openSave();
    fireEvent.click(legend(/2\s*with settings/));
    expect(screen.getByRole('button', { name: /^Paint/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Notes/ })).toBeEnabled();
    fireEvent.keyDown(legend(/2\s*with settings/), { key: 'Escape' });
    expect(screen.getByRole('button', { name: /^Paint/ })).toBeEnabled();
  });

  it('save-windows: shows the settings of the system when a person asks for them', async () => {
    await openSave();
    expect(screen.queryByRole('button', { name: 'Taskbar' })).toBeNull();
    fireEvent.click(legend(/1\s*Windows setting/));
    expect(screen.getByText('What Windows remembers for you. Click one to see it')).toBeVisible();
    expect(openApp('Taskbar').getByText('4 values')).toBeVisible();
  });

  it('has no search on a page of few apps', async () => {
    await openSave();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('finds an app by its name and by its package', async () => {
    await openSave({ onStartCapture: vi.fn().mockResolvedValue(captureOfMany()) });
    const search = screen.getByRole('searchbox', { name: 'Find an app' });
    await userEvent.type(search, 'example.pa');
    expect(screen.getByRole('button', { name: /^Paint/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Notes/ })).toBeDisabled();
    expect(screen.getByText('1 app found: Paint')).toBeVisible();
  });

  it('save-search-none: says that no app has this name, and shows all of them again with Escape', async () => {
    await openSave({ onStartCapture: vi.fn().mockResolvedValue(captureOfMany()) });
    const search = screen.getByRole('searchbox', { name: 'Find an app' });
    await userEvent.type(search, 'chess');
    expect(screen.getByText('No app called “chess” on this computer')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(screen.getByRole('button', { name: /^Notes/ })).toBeEnabled();
  });

  it('save-list: groups the list, with settings of the system under their own heading', async () => {
    await openSave();
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByRole('region', { name: 'Apps, 3 of 3' })).toBeVisible();
    expect(within(screen.getByRole('region', { name: 'Windows settings, 1 of 1' })).getByRole('button', { name: 'Taskbar' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'System settings' }));
    expect(screen.queryByRole('region', { name: /^Apps/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Taskbar' })).toBeVisible();
  });

  it('save-app: opens a card that says what the app is and what the file will have, with a switch for each', async () => {
    const [notes, ...others] = capture().appsIncluded!;
    await openSave({ onStartCapture: vi.fn().mockResolvedValue(capture({ appsIncluded: [{ ...notes, maker: 'Example Works', version: '2.1' }, ...others] })) });
    const card = openApp('Notes');
    expect(card.getByText('Example Works, 2.1')).toBeVisible();
    expect(card.getByRole('switch', { name: 'Save this app' })).toBeChecked();
    expect(card.getByRole('switch', { name: 'Save its settings' })).toBeChecked();
    expect(card.getByText('Found by')).toBeVisible();
  });

  it('opens a card that says why settings are missing and where the app is from', async () => {
    await openSave();
    const card = openApp('Paint');
    expect(card.getByRole('heading', { name: 'Paint' })).toBeVisible();
    expect(card.getByText('They are there, but could not be read')).toBeVisible();
    expect(card.getByText('Microsoft Store, Example.Paint')).toBeVisible();
  });
});

describe('what an engine can add to an app', () => {
  const scan = (more: object) => openSave({ onStartCapture: vi.fn().mockResolvedValue(capture({ appsIncluded: capture().appsIncluded!.map((app, index) => (index === 0 ? { ...app, ...more } : app)) })) });

  it('shows its icon, and the maker and the version on its card', async () => {
    await scan({ icon: 'data:image/png;base64,AAAA', maker: 'Example Works', version: '1.2.3' });
    expect(screen.getByRole('button', { name: /^Notes/ }).querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,AAAA');
    expect(openApp('Notes').getByText('Example Works, 1.2.3')).toBeVisible();
  });

  it('shows the letters when there is no icon, or when it cannot be drawn', async () => {
    await scan({ icon: 'data:image/png;base64,AAAA' });
    const tile = screen.getByRole('button', { name: /^Notes/ });
    fireEvent.error(tile.querySelector('img')!);
    expect(tile).toHaveTextContent('NO');
    expect(screen.getByRole('button', { name: /^Paint/ })).toHaveTextContent('PA');
  });
});

describe('settings that are missing', () => {

  it('says that an app goes without its settings', async () => {
    await openSave();
    expect(legend(/1\s*without its settings/)).toBeVisible();
  });

  it('says it of a part as well', async () => {
    await openSave({ onStartCapture: vi.fn().mockResolvedValue(capture(answerOf([app('Paint')], [module('Paint', { reason: 'too_large' })]))) });
    expect(legend(/1\s*without some settings/)).toBeVisible();
    await saveNow();
    expect(screen.getByText('Some settings of 1 app are missing')).toBeVisible();
  });
});

describe('leaving things out', () => {
  it('save-off: counts an app that is turned off, says that it is not saved, and turns it back on', async () => {
    await openSave({ onCaptureWithout: vi.fn() });
    fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save this app' }));
    closeCard();
    expect(heading('Save 2 apps')).toBeVisible();
    fireEvent.click(legend(/1\s*turned off/));
    expect(screen.getByText('Turned off, so it won’t be saved')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Turn it back on' }));
    expect(heading('Save 3 apps')).toBeVisible();
    expect(screen.queryByRole('button', { name: /turned off/ })).toBeNull();
  });

  it('runs the capture again without what the person left out, and shows that answer', async () => {
    const without = capture({ outputPath: 'C:\\cache\\second.endstate', appsIncluded: capture().appsIncluded!.slice(1), configModules: capture().configModules!.slice(2) });
    const onCaptureWithout = vi.fn().mockResolvedValue(without);
    const { props } = await openSave({ onCaptureWithout });
    fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save this app' }));
    closeCard();
    expect(heading('Save 2 apps')).toBeVisible();
    fireEvent.click(openApp('Mail').getByRole('switch', { name: /Save its settings/ }));
    closeCard();
    expect(legend(/1\s*turned off/)).toBeVisible();

    rested();
    await saveNow();
    expect(onCaptureWithout).toHaveBeenCalledWith(['winget:Example.Notes', 'apps.notes', 'apps.mail'], []);
    expect(props.onSaveToFile).toHaveBeenCalledWith({ ...without, partial: true }, expect.anything());
    expect(screen.getByTestId('save-receipt-contents')).toHaveTextContent('2 apps');
    fireEvent.click(screen.getByRole('button', { name: 'What else?' }));
    const card = within(screen.getByRole('dialog', { name: 'Not in this file' }));
    expect(card.getByText('You left out 2')).toBeVisible();
    expect(card.getByText('Notes')).toBeInTheDocument();
    expect(card.getByText('Settings of Mail')).toBeInTheDocument();
  });

  it('save-app-keeps: leaves out only the files that a save keeps, for this save, and still has the whole computer', async () => {
    const note = 'Endstate keeps these files and never sets them.';
    const look = (files: number, saved: boolean) => capture(answerOf([app('Notes'), app('Mail')], [module('Notes', { filesCaptured: files, keptOnly: [{ message: note, saved }] }), module('Mail')]));
    const onCaptureWithout = vi.fn().mockResolvedValue(look(4, false));
    const { props, rerender } = await openSave({ onStartCapture: vi.fn().mockResolvedValue(look(4, true)), onCaptureWithout });
    const choice = () => openApp('Notes').getByRole('switch', { name: 'Keep a copy of files that a setup does not bring back' });
    const kept = choice();
    expect(kept).toBeChecked();
    expect(kept).toHaveAccessibleDescription('They stay in the save, only for you');
    expect(screen.getByRole('dialog')).toHaveTextContent(note);
    fireEvent.click(kept);
    expect(kept).not.toBeChecked();
    expect(kept).toHaveAccessibleDescription(/^This save will not have them/);
    closeCard();

    rested();
    await saveNow();
    expect(onCaptureWithout).toHaveBeenCalledWith([], ['apps.notes']);
    expect(props.onSaveToFile).toHaveBeenCalledWith(expect.not.objectContaining({ partial: true }), expect.anything());

    // The screen stays mounted, and the next save starts with a new look.
    rested();
    rerender(<SaveFlow {...props} asked={1} />);
    await waitFor(() => expect(saveButton()).toBeInTheDocument());
    expect(choice()).toBeChecked();
    closeCard();
    rested();
    await saveNow();
    expect(onCaptureWithout).toHaveBeenCalledTimes(1);
  });

  it('brings an app back in the same place', async () => {
    const { props } = await openSave({ onCaptureWithout: vi.fn() });
    const card = openApp('Notes');
    fireEvent.click(card.getByRole('switch', { name: 'Save this app' }));
    expect(card.queryByRole('switch', { name: /Save its settings/ })).toBeNull();
    fireEvent.click(card.getByRole('switch', { name: 'Save this app' }));
    closeCard();
    await saveNow();
    expect(props.onCaptureWithout).not.toHaveBeenCalled();
  });

  it('leaves a group out with one press, and says when nothing is left', async () => {
    await openSave({ onCaptureWithout: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Apps, 3 of 3' })).getByRole('button', { name: 'Turn all off' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Save Taskbar' }));
    expect(heading('Nothing left to save')).toBeVisible();
    expect(saveButton()).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Save Notes' }));
    expect(heading('Save 1 app')).toBeVisible();
  });

  it('leaves all settings out from the filter, and saves them again there', async () => {
    await openSave({ onCaptureWithout: vi.fn() });
    fireEvent.click(legend(/2\s*with settings/));
    fireEvent.click(screen.getByRole('button', { name: 'Leave all settings out' }));
    expect(legend(/0\s*with settings/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save all settings' }));
    expect(legend(/2\s*with settings/)).toBeVisible();
  });

  it('offers to look again when an app is gone since the look, and writes nothing', async () => {
    const onCaptureWithout = vi.fn().mockRejectedValue(new EngineEnvelopeError({ code: 'MANIFEST_VALIDATION_ERROR', message: 'unknown id example-notes' } as never));
    const { props } = await openSave({ onCaptureWithout });
    fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save this app' }));
    closeCard();
    vi.useFakeTimers();
    try {
      // The package manager gets its rest before each look.
      fireEvent.click(saveButton());
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(onCaptureWithout).not.toHaveBeenCalled();
      // The time from the first look to the press is real, so only steps find where the next rest starts.
      for (let step = 0; step < 40 && onCaptureWithout.mock.calls.length === 0; step += 1) await act(() => vi.advanceTimersByTimeAsync(100));
      expect(onCaptureWithout).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/The apps on this computer have changed/)).toBeVisible();
      expect(props.onSaveToFile).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Look again' }));
      await act(() => vi.advanceTimersByTimeAsync(4_800));
      expect(props.onStartCapture).toHaveBeenCalledTimes(1);
      await act(() => vi.advanceTimersByTimeAsync(300));
      expect(props.onStartCapture).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the file', () => {
  const nameField = () => screen.getByRole('textbox', { name: 'Name of the file' });

  it('saves under the name on the screen, in the folder of Endstate', async () => {
    const { props } = await openSave();
    fireEvent.change(nameField(), { target: { value: 'holiday laptop.endstate' } });
    await saveNow();
    expect(props.onSaveToFile).toHaveBeenCalledWith(capture(), { fileName: 'holiday laptop.endstate', place: 'folder' });
  });

  it('starts with a name that is free', async () => {
    const taken = new Set<string>();
    const onIsTaken = vi.fn(async (name: string) => { if (taken.size === 0) taken.add(name); return taken.has(name); });
    await openSave({ onIsTaken });
    expect((nameField() as HTMLInputElement).value).toMatch(/^my-computer-\d+-[a-z]+-2$/);
  });

  it('says why a name cannot be used, and does not save', async () => {
    await openSave();
    fireEvent.change(nameField(), { target: { value: 'a/b' } });
    expect(screen.getByText(/A name cannot have/)).toBeVisible();
    expect(saveButton()).toBeDisabled();
  });

  it('save-name-taken: asks before it replaces a file, says when that one was saved, and can be left without an answer', async () => {
    const at = new Date();
    at.setHours(14, 2, 0, 0);
    const { props } = await openSave({ onIsTaken: vi.fn(async (name: string) => name === 'laptop.endstate'), onWrittenAt: vi.fn(async () => at.toISOString()) });
    fireEvent.change(nameField(), { target: { value: 'laptop' } });
    fireEvent.click(saveButton());
    const question = await screen.findByRole('dialog', { name: 'laptop is already there' });
    expect(question).toHaveAccessibleDescription('It was saved today at 14:02. If you replace it, that file is gone.');
    fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(saveButton()).toHaveFocus());
    expect(props.onSaveToFile).not.toHaveBeenCalled();

    fireEvent.click(saveButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Keep both' }));
    await screen.findByRole('heading', { name: /^Saved/ });
    expect(props.onSaveToFile).toHaveBeenCalledWith(expect.anything(), { fileName: 'laptop-2.endstate', place: 'folder' });
  });

  it('replaces the file when the person says so', async () => {
    const { props } = await openSave({ onIsTaken: vi.fn(async (name: string) => name === 'laptop.endstate') });
    fireEvent.change(nameField(), { target: { value: 'laptop' } });
    fireEvent.click(saveButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Replace it' }));
    await screen.findByRole('heading', { name: /^Saved/ });
    expect(props.onSaveToFile).toHaveBeenCalledWith(expect.anything(), { fileName: 'laptop.endstate', place: 'folder' });
  });

  it('gives an answer without a bundle the ending of a list', async () => {
    const { props } = await openSave({ onStartCapture: vi.fn().mockResolvedValue(capture({ outputFormat: 'jsonc' })) });
    fireEvent.change(nameField(), { target: { value: 'laptop' } });
    await saveNow();
    expect(props.onSaveToFile).toHaveBeenCalledWith(expect.anything(), { fileName: 'laptop.jsonc', place: 'folder' });
  });

  const choosePlace = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name: /^to/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Where should it go?' })).getByRole('button', { name }));
  };

  it('leads to the page of the backup when that place is not ready, and does not choose it', async () => {
    const onOpenHostedBackup = vi.fn();
    await openSave({ hostedBackupSupported: true, onOpenHostedBackup });
    fireEvent.click(screen.getByRole('button', { name: /^to/ }));
    expect(screen.getByRole('button', { name: 'Endstate Cloud' })).toHaveAccessibleDescription('Sign in first');
    fireEvent.click(screen.getByRole('button', { name: 'Endstate Cloud' }));
    expect(onOpenHostedBackup).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /^to\s*This computer/ })).toBeVisible();
  });

  it('sends the save to the online backup, and says when the person stopped it', async () => {
    const onPushToHostedBackup = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const { props } = await openSave({ hostedBackupSupported: true, hostedBackupSignedIn: true, hostedBackupSubscriptionStatus: 'active', onOpenHostedBackup: vi.fn(), onPushToHostedBackup });
    choosePlace('Endstate Cloud');
    fireEvent.click(saveButton());
    await waitFor(() => expect(onPushToHostedBackup).toHaveBeenCalledWith('C:\\cache\\capture.endstate'));
    await looked();
    await saveNow();
    expect(props.onSaveToFile).not.toHaveBeenCalled();
    expect(screen.getByTestId('save-receipt-name')).toHaveTextContent('Endstate Cloud');
    expect(screen.queryByRole('button', { name: 'Show the file' })).toBeNull();
  });

  it('does not send a save with something left out to the online backup', async () => {
    await openSave({ hostedBackupSupported: true, hostedBackupSignedIn: true, hostedBackupSubscriptionStatus: 'active', onOpenHostedBackup: vi.fn(), onPushToHostedBackup: vi.fn(), onCaptureWithout: vi.fn() });
    choosePlace('Endstate Cloud');
    fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save this app' }));
    closeCard();
    expect(screen.getByText(/Endstate Cloud holds the whole computer/)).toBeVisible();
    expect(saveButton()).toBeDisabled();
  });

  it('save-packing: shows what goes into the file, and cannot be left', async () => {
    await openSave({ onSaveToFile: vi.fn(never) });
    fireEvent.click(saveButton());
    expect(await screen.findByRole('heading', { name: 'Packing 3 apps' })).toBeVisible();
    expect(looks()).toEqual(['ghost', 'ghost', 'ghost']);
    expect(screen.getByTestId('save-receipt-name')).toHaveTextContent(/\.endstate$/);
    expect(screen.queryByTestId('save-flow-back')).toBeNull();
  });
});

describe('the receipt', () => {
  it('saved: says what was saved, where, and what is not in it', async () => {
    const { props } = await openSave();
    await saveNow();
    expect(screen.getByText('In Documents, in the Endstate folder. Copy it off before you wipe this computer')).toBeVisible();
    expect(screen.getByTestId('save-receipt-name')).toHaveTextContent('my-computer.endstate');
    expect(screen.getByTestId('save-receipt-contents')).toHaveTextContent('3 apps, 2 with settings');
    expect(screen.getByRole('region', { name: 'Not in this file' })).toHaveTextContent('Not in this file: documents, photos, mail, browser bookmarks, browser passwords and app licences');
    // It can work the next time, so it has its picture and the button.
    expect(screen.getByRole('heading', { level: 1, name: 'Saved' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Apps without all of their settings' })).toHaveTextContent('PaintIts settings could not be read, so only the app is saved');
    expect(screen.getByRole('button', { name: 'Try again: Paint' })).toBeVisible();
    expect(props.onSaved).toBeUndefined();
  });

  it('never says that a file holds no passwords', async () => {
    await openSave();
    await saveNow();
    expect(screen.getByTestId('save-flow')).not.toHaveTextContent(/\b(no|without|free of) (passwords?|logins?|keys?)\b/i);
    // It says the opposite: one can be in it.
    expect(screen.getByTestId('save-typed-logins')).toHaveTextContent(/a password or key in your settings can be in it/);
  });

  it('forgets the save when the person is done', async () => {
    const onFlowReset = vi.fn();
    const { props } = await openSave({ onFlowReset });
    await saveNow();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onFlowReset).toHaveBeenCalledTimes(1);
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });
});

