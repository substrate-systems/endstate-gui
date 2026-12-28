import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, userEvent, waitFor, within } from '../../../test/test-utils';
import { answerOf, app, module } from '../../../test/save-answer';
import { capture, closeCard, openApp, openSave, renderSave, rested, saveButton, saveNow } from '../../../test/save-flow';
import { EngineEnvelopeError } from '@/lib/engine-envelope-error';
import { readOtherSystem } from '@/lib/other-system';
import { SaveFlow } from './save-flow';

const never = () => new Promise<never>(() => {});
const heading = (name: string) => screen.getByRole('heading', { level: 1, name });
const legend = (name: RegExp) => screen.getByRole('button', { name });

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
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    looks[1](capture());
    await waitFor(() => expect(saveButton()).toBeInTheDocument());
  }, 12_000);

  it('shows the apps as the engine names them, and a dash for what it has not said', () => {
    const event = (app: string, name: string) => ({ app, name, action: 'present' });
    renderSave({ onStartCapture: vi.fn(never), liveAppEvents: [event('Example.Notes', 'Notes'), event('Example.Notes', 'Notes'), event('Example.Mail', 'Mail')] });
    expect(heading('Finding your apps')).toBeVisible();
    const counts = screen.getByRole('group', { name: 'In this save' });
    expect(counts).toHaveTextContent('2 found');
    expect(counts).toHaveTextContent('– with settings');
    expect(counts).not.toHaveTextContent('0');
  });

  it('says what went wrong, and looks again on request', async () => {
    const onStartCapture = vi.fn().mockRejectedValueOnce(new Error('winget is not available')).mockResolvedValue(capture());
    renderSave({ onStartCapture });
    expect(await screen.findByText('winget is not available')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('button', { name: 'Save' });
    expect(onStartCapture).toHaveBeenCalledTimes(2);
  });

  it('says that a computer has no apps, and offers no Save', async () => {
    renderSave({ onStartCapture: vi.fn().mockResolvedValue(capture(answerOf([]))) });
    expect(await screen.findByRole('heading', { name: 'No apps found' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Look again' })).toBeVisible();
  });
});

describe('the apps', () => {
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

  it('shows the settings of the system when a person asks for them', async () => {
    await openSave();
    expect(screen.queryByRole('button', { name: 'Taskbar' })).toBeNull();
    fireEvent.click(legend(/1\s*Windows setting/));
    expect(openApp('Taskbar').getByText('4 values')).toBeVisible();
  });

  it('finds an app by its name and by its package', async () => {
    await openSave();
    const search = screen.getByRole('searchbox', { name: 'Find an app' });
    await userEvent.type(search, 'example.pa');
    expect(screen.getByRole('button', { name: /^Paint/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Notes/ })).toBeDisabled();
    await userEvent.type(search, 'x');
    expect(screen.getByText('No app has this name')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(search).toHaveValue('');
  });

  it('groups the list, with settings of the system under their own heading', async () => {
    await openSave();
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByRole('region', { name: 'Apps, 3' })).toBeVisible();
    expect(within(screen.getByRole('region', { name: 'Windows settings, 1' })).getByRole('button', { name: 'Taskbar' })).toBeVisible();
  });

  it('opens a card that says why settings are missing and where the app is from', async () => {
    await openSave();
    const card = openApp('Paint');
    expect(card.getByRole('heading', { name: 'Paint' })).toBeVisible();
    expect(card.getByText('They are there, but could not be read')).toBeVisible();
    expect(card.getByText('Microsoft Store')).toBeVisible();
    expect(card.getByText('Example.Paint')).toBeVisible();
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
  it('runs the capture again without what the person left out, and shows that answer', async () => {
    const without = capture({ outputPath: 'C:\\cache\\second.endstate', appsIncluded: capture().appsIncluded!.slice(1), configModules: capture().configModules!.slice(2) });
    const onCaptureWithout = vi.fn().mockResolvedValue(without);
    const { props } = await openSave({ onCaptureWithout });
    fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save this app' }));
    closeCard();
    expect(heading('Save 2 apps')).toBeVisible();
    fireEvent.click(openApp('Mail').getByRole('switch', { name: /Save its settings/ }));
    closeCard();
    expect(legend(/1\s*left out/)).toBeVisible();

    rested();
    await saveNow();
    expect(onCaptureWithout).toHaveBeenCalledWith(['winget:Example.Notes', 'apps.notes', 'apps.mail'], []);
    expect(props.onSaveToFile).toHaveBeenCalledWith({ ...without, partial: true }, expect.anything());
    expect(screen.getByTestId('save-receipt-contents')).toHaveTextContent('2 apps, 1 system setting');
    expect(screen.getByText('You left out 2')).toBeVisible();
    expect(screen.getByText('Notes')).toBeInTheDocument();
    expect(screen.getByText('Settings of Mail')).toBeInTheDocument();
  });

  it('leaves out only the files that a save keeps, for this save, and still has the whole computer', async () => {
    const note = 'Endstate keeps these files and never sets them.';
    const look = (files: number, saved: boolean) => capture(answerOf([app('Notes'), app('Mail')], [module('Notes', { filesCaptured: files, keptOnly: [{ message: note, saved }] }), module('Mail')]));
    const onCaptureWithout = vi.fn().mockResolvedValue(look(4, false));
    const { props, rerender } = await openSave({ onStartCapture: vi.fn().mockResolvedValue(look(4, true)), onCaptureWithout });
    const choice = () => openApp('Notes').getByRole('switch', { name: 'Keep a copy of files that a setup does not bring back' });
    const kept = choice();
    expect(kept).toBeChecked();
    expect(kept).toHaveAccessibleDescription(note);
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
    fireEvent.click(within(screen.getByRole('region', { name: 'Apps, 3' })).getByRole('button', { name: 'Turn all off' }));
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

describe('another system', () => {
  const linux = readOtherSystem({
    target: 'linux',
    actions: [
      { id: 'example-notes', plannedAction: 'install' },
      { id: 'example-mail', plannedAction: 'skip', mapping: { outcome: 'stand_in', suggestions: [{ id: 'a', name: 'A', note: '' }] } as never },
    ],
    modules: [
      { moduleId: 'apps.notes', displayName: 'Notes', appIds: ['example-notes'], files: 'restored' },
      { moduleId: 'apps.mail', displayName: 'Mail', appIds: ['example-mail'], files: 'stays' },
    ],
  })!;

  it('says how many apps install there, and the same on each card', async () => {
    const onAskOtherSystems = vi.fn().mockResolvedValue([linux]);
    await openSave({ onAskOtherSystems });
    expect(onAskOtherSystems).toHaveBeenCalledWith('C:\\cache\\capture.endstate');
    const counts = await screen.findByRole('group', { name: 'On Linux' });
    expect(counts).toHaveTextContent('1 installs by itself');
    expect(counts).toHaveTextContent('1 needs a choice');
    expect(counts).toHaveTextContent('1 not known');
    expect(counts).toHaveTextContent('1 brings its settings');
    const card = openApp('Notes');
    expect(card.getByText('Installs by itself')).toBeVisible();
    expect(card.getByText('Come along')).toBeVisible();
  });

  it('gives no number of settings when the engine does not say it for each app', async () => {
    const settings = new Map([...linux.settings].filter(([id]) => id !== 'example-mail'));
    await openSave({ onAskOtherSystems: vi.fn().mockResolvedValue([{ ...linux, settings }]) });
    expect(await screen.findByRole('group', { name: 'On Linux' })).not.toHaveTextContent(/settings/);
  });

  it('says nothing and saves as usual when the engine has no answer', async () => {
    await openSave({ onAskOtherSystems: vi.fn().mockRejectedValue(new Error('no catalogue')) });
    expect(screen.queryByRole('group', { name: /^On / })).toBeNull();
    await saveNow();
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

  it('asks before it replaces a file', async () => {
    const { props } = await openSave({ onIsTaken: vi.fn(async (name: string) => name === 'laptop.endstate') });
    fireEvent.change(nameField(), { target: { value: 'laptop' } });
    fireEvent.click(saveButton());
    expect(await screen.findByText('laptop.endstate is already there')).toBeVisible();
    expect(props.onSaveToFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep both' }));
    await screen.findByRole('heading', { name: 'Saved, but not everything' });
    expect(props.onSaveToFile).toHaveBeenCalledWith(expect.anything(), { fileName: 'laptop-2.endstate', place: 'folder' });
  });

  it('replaces the file when the person says so', async () => {
    const { props } = await openSave({ onIsTaken: vi.fn(async (name: string) => name === 'laptop.endstate') });
    fireEvent.change(nameField(), { target: { value: 'laptop' } });
    fireEvent.click(saveButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Replace it' }));
    await screen.findByRole('heading', { name: 'Saved, but not everything' });
    expect(props.onSaveToFile).toHaveBeenCalledWith(expect.anything(), { fileName: 'laptop.endstate', place: 'folder' });
  });

  it('gives an answer without a bundle the ending of a list', async () => {
    const { props } = await openSave({ onStartCapture: vi.fn().mockResolvedValue(capture({ outputFormat: 'jsonc' })) });
    fireEvent.change(nameField(), { target: { value: 'laptop' } });
    await saveNow();
    expect(props.onSaveToFile).toHaveBeenCalledWith(expect.anything(), { fileName: 'laptop.jsonc', place: 'folder' });
  });

  const choosePlace = (name: RegExp) => {
    fireEvent.click(screen.getByRole('button', { name: /^to/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Where should it go?' })).getByRole('button', { name }));
  };

  it('leads to the page of the backup when that place is not ready, and does not choose it', async () => {
    const onOpenHostedBackup = vi.fn();
    await openSave({ hostedBackupSupported: true, onOpenHostedBackup });
    choosePlace(/Endstate Cloud.*Sign in first/);
    expect(onOpenHostedBackup).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /^to\s*This computer/ })).toBeVisible();
  });

  it('sends the save to the online backup, and says when the person stopped it', async () => {
    const onPushToHostedBackup = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const { props } = await openSave({ hostedBackupSupported: true, hostedBackupSignedIn: true, hostedBackupSubscriptionStatus: 'active', onOpenHostedBackup: vi.fn(), onPushToHostedBackup });
    choosePlace(/Endstate Cloud/);
    fireEvent.click(saveButton());
    await waitFor(() => expect(onPushToHostedBackup).toHaveBeenCalledWith('C:\\cache\\capture.endstate'));
    await screen.findByRole('button', { name: 'Save' });
    await saveNow();
    expect(props.onSaveToFile).not.toHaveBeenCalled();
    expect(screen.getByTestId('save-receipt-name')).toHaveTextContent('Endstate Cloud');
    expect(screen.queryByRole('button', { name: 'Show the file' })).toBeNull();
  });

  it('does not send a save with something left out to the online backup', async () => {
    await openSave({ hostedBackupSupported: true, hostedBackupSignedIn: true, hostedBackupSubscriptionStatus: 'active', onOpenHostedBackup: vi.fn(), onPushToHostedBackup: vi.fn(), onCaptureWithout: vi.fn() });
    choosePlace(/Endstate Cloud/);
    fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save this app' }));
    closeCard();
    expect(screen.getByText(/Endstate Cloud holds the whole computer/)).toBeVisible();
    expect(saveButton()).toBeDisabled();
  });

  it('cannot be left while it saves', async () => {
    await openSave({ onSaveToFile: vi.fn(never) });
    fireEvent.click(saveButton());
    expect(await screen.findByRole('heading', { name: 'Saving 3 apps' })).toBeVisible();
    expect(screen.queryByTestId('save-flow-back')).toBeNull();
  });
});

describe('the receipt', () => {
  it('says what was saved, where, and what is not in it', async () => {
    const { props } = await openSave();
    await saveNow();
    expect(screen.getByText('In Documents › Endstate › Profiles. Copy it off before you wipe this computer.')).toBeVisible();
    expect(screen.getByTestId('save-receipt-name')).toHaveTextContent('my-computer.endstate');
    expect(screen.getByTestId('save-receipt-contents')).toHaveTextContent('3 apps, 2 with settings, 1 system setting');
    const missing = screen.getByRole('region', { name: 'Not in this file' });
    expect(missing).toHaveTextContent('Documents, photos, mail, browser bookmarks, browser passwords and app licences');
    expect(missing).toHaveTextContent('Settings of 1 app are missing');
    expect(missing).toHaveTextContent('Paint: They are there, but could not be read');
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

