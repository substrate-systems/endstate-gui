/** What the screen says about a file must be so: a person wipes the computer on its word. */

import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, userEvent, waitFor, within } from '../../../test/test-utils';
import { answerOf, app, lost, module } from '../../../test/save-answer';
import { capture, closeCard, openApp, openSave, renderSave, rested, saveButton, saveNow } from '../../../test/save-flow';
import { EngineEnvelopeError } from '@/lib/engine-envelope-error';
import { readOtherSystem, type OtherSystem } from '@/lib/other-system';
import { loadSettings, saveSettings } from '@/settings';
import { SaveFlow } from './save-flow';

const base = capture();
const [notes, paint, mail] = base.appsIncluded!;
const looks = (more: object) => ({ onStartCapture: vi.fn().mockResolvedValue(capture(more)) });
const complete = { configModules: base.configModules!.map(row => row.id === 'apps.paint' ? module('Paint', lost('not_found')) : row) };
const legend = (name: RegExp) => screen.getByRole('button', { name });
const nameField = () => screen.getByRole('textbox', { name: 'Name of the file' }) as HTMLInputElement;
const switchOff = (app: string, name: string | RegExp = 'Save this app') => { fireEvent.click(openApp(app).getByRole('switch', { name })); closeCard(); };
/** The same app, from a manager whose list can fail. */
const flatpakMail = app('Mail', { source: 'flatpak', id: 'org.example.Mail', moduleIds: ['apps.mail'] });
const receipt = () => screen.getByTestId('save-receipt');
describe('what the look could not read', () => {
  const discovery = { sources: [{ id: 'flatpak-applications', state: 'failed' }], warnings: [{ code: 'source_failed', source: 'flatpak-applications' }, { code: 'settings_linux_variant_missing', itemId: 'shell' }] };
  const modulesWithoutApp = [...base.modulesWithoutApp!, { id: 'apps.shell', displayName: 'Shell' }];

  it('is named before the save and on the receipt', async () => {
    await openSave(looks({ discovery, modulesWithoutApp }));
    expect(screen.getByTestId('save-unread')).toHaveTextContent("Endstate couldn't read Flatpak");
    expect(openApp('Settings of Shell').getByText("Endstate can't save them on Linux yet")).toBeVisible();
    closeCard();
    await saveNow();
    expect(receipt()).toHaveTextContent("Endstate couldn't read Flatpak");
    expect(receipt()).toHaveTextContent("Settings of Shell: Endstate can't save them on Linux yet");
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Saved, but not everything');
  });

  it('is said also on a computer without an app', async () => {
    renderSave(looks({ ...answerOf([]), discovery: { sources: discovery.sources } }));
    expect(await screen.findByRole('heading', { name: 'No apps found' })).toBeVisible();
    expect(screen.getByText("Endstate couldn't read Flatpak")).toBeVisible();
  });
});

describe('what this version does not know', () => {
  it('is named before the save and on the receipt, with a way to look again', async () => {
    await openSave(looks({ ...complete, warnings: [{ code: 'a_code_of_tomorrow', message: 'Three apps have no name.' }] }));
    const text = 'Not known if this save has everything. Three apps have no name.';
    expect(screen.getByTestId('save-unsure')).toHaveTextContent(text);
    expect(within(screen.getByTestId('save-unsure')).getByRole('button', { name: 'Look again' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /note/ })).toBeNull();
    await saveNow();
    expect(screen.getByRole('heading', { level: 1, name: 'Saved, but not everything is known' })).toBeVisible();
    expect(within(receipt()).getByTestId('save-unread')).toHaveTextContent(text);
    expect(within(receipt()).getByRole('button', { name: 'Look again' })).toBeVisible();
    expect(screen.queryByTestId('save-whole')).toBeNull();
  });
});

describe('more lines than the screen has room for', () => {
  it('are behind the button with the notes, the least serious first', async () => {
    await openSave(looks({
      discovery: { sources: [{ id: 'flatpak-applications', state: 'failed' }] },
      warnings: [{ code: 'one_of_tomorrow', message: 'One.' }, { code: 'two_of_tomorrow', message: 'Two.' }, { code: 'optional_driver_unavailable', message: 'x', driver: 'chocolatey' }, { code: 'two_copies_installed', message: 'A clock was skipped.' }],
    }));
    expect(screen.getAllByRole('note').map((line) => line.dataset.testid)).toEqual(['save-unread', 'save-unsure', 'save-unsure']);
    fireEvent.click(screen.getByRole('button', { name: '2 notes' }));
    const dialog = within(screen.getByRole('dialog', { name: '2 notes about this save' }));
    expect(dialog.getByText('Chocolatey is not on this computer')).toBeVisible();
    expect(dialog.getByText('A clock was skipped')).toBeVisible();
  });
});

describe('a folded line that takes back a choice', () => {
  it('closes the notes, and the focus is back on their button', async () => {
    const odd = (...codes: string[]) => codes.map((code) => ({ code, message: `${code}.` }));
    const onStartCapture = vi.fn()
      .mockResolvedValueOnce(capture({ discovery: { sources: [{ id: 'flatpak-applications', state: 'succeeded' }] }, appsIncluded: [notes, paint, flatpakMail], warnings: odd('one_of_tomorrow') }))
      .mockResolvedValue(capture({ discovery: { sources: [{ id: 'flatpak-applications', state: 'failed' }] }, appsIncluded: [notes, paint], warnings: [...odd('one_of_tomorrow', 'two_of_tomorrow'), { code: 'two_copies_installed', message: 'A clock was skipped.' }] }));
    await openSave({ onStartCapture, onCaptureWithout: vi.fn() });
    switchOff('Mail');
    rested();
    fireEvent.click(screen.getByRole('button', { name: 'Look again' }));
    fireEvent.click(await screen.findByRole('button', { name: '3 notes' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save it if it comes back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: /^\d notes$/ })).toHaveFocus();
    // Mail was found before and is wanted now, so the line about it is in sight.
    expect(screen.getByText('Endstate found Mail before, and does not find it now')).toBeVisible();
  });
});

describe('the receipt', () => {
  const paint = (reason?: string) => looks({ configModules: base.configModules!.map((module) => (module.id === 'apps.paint' ? { ...module, reason } : module)) });
  const line = () => screen.getByText('Settings of 1 app are missing').closest('details')!;

  it.each([['not_readable', true], ['failed', true], ['unsafe_location', false]])('has no tick when settings are missing, and opens the line when it can work next time (%s)', async (reason, isOpen) => {
    await openSave(paint(reason));
    await saveNow();
    expect(screen.getByRole('heading', { level: 1, name: 'Saved, but not everything' })).toBeVisible();
    expect(screen.queryByTestId('save-whole')).toBeNull();
    expect(line().open).toBe(isOpen);
  });

  it('names the app of settings that failed, and has the words of the engine behind the details alone', async () => {
    const RAW = 'module apps.paint: open settings.db: resource busy';
    const failed = (configModules: typeof base.configModules) => looks({ configModules, configsCaptureErrors: [RAW, RAW] });
    // An engine that leaves out the reason says "error" all the same.
    for (const reason of ['failed', undefined]) {
      await openSave(failed(base.configModules!.map((module) => (module.id === 'apps.paint' ? { ...module, status: 'error', filesCaptured: 0, reason } : module))));
      await saveNow();
      expect(line()).toHaveTextContent('Paint: Something went wrong with them');
      expect(screen.queryByTestId('save-whole')).toBeNull();
      expect(screen.queryByText(RAW)).toBeNull();
      cleanup();
    }
    // The person switched the details on. No row names a loss, and still something failed.
    saveSettings({ ...loadSettings(), showDetails: true });
    await openSave(failed(base.configModules!.filter((module) => module.id !== 'apps.paint')));
    await saveNow();
    expect(screen.queryByTestId('save-whole')).toBeNull();
    expect(within(receipt()).getByRole('list', { name: 'Notes about this save' })).toHaveTextContent('Endstate had a problem with some settings');
    expect(screen.queryByText(RAW)).toBeNull();
    await userEvent.click(within(receipt()).getByRole('button', { name: 'Details' }));
    expect(screen.getAllByText(RAW)).toHaveLength(1);
  });

  it('has a tick when nothing is missing', async () => {
    await openSave(paint('not_found'));
    await saveNow();
    expect(screen.getByTestId('save-whole')).toBeInTheDocument();
  });

  it('says in one line under "Saved" what failed after the file was saved', async () => {
    await openSave({ ...looks(complete), onSaveToFile: vi.fn().mockResolvedValue({ saved: true, path: '/saves/one.endstate', problem: "Endstate can't compare with this save later" }) });
    await saveNow();
    expect(screen.getByRole('heading', { level: 1, name: 'Saved' })).toBeVisible();
    expect(screen.getByTestId('save-problem')).toHaveTextContent("Endstate can't compare with this save later");
  });

  it('has no tick while settings stay on this computer by a rule', async () => {
    await openSave(paint('account_bound'));
    await saveNow();
    expect(screen.getByText('Settings of 1 app stay on this computer')).toBeVisible();
    expect(screen.queryByTestId('save-whole')).toBeNull();
  });

  it('says in a box of its own what was left out and is in the file', async () => {
    await openSave({ onCaptureWithout: vi.fn().mockResolvedValue(capture()) });
    switchOff('Notes');
    rested();
    await saveNow();
    const box = within(screen.getByRole('region', { name: 'Left out, and still in the file' }));
    expect(box.getByText('1 thing that you left out is still in the file')).toBeVisible();
    expect(box.getByText('Notes:')).toBeVisible();
    expect(box.getByText('You left it out, and the engine saved it')).toBeVisible();
  });
});

describe('what the engine says about settings of the system', () => {
  it('is a note, and is on the card and on the receipt', async () => {
    await openSave(looks({ configModules: base.configModules!.map((module) => (module.id === 'windows-settings.taskbar' ? { ...module, warnings: ['One value was skipped.'] } : module)) }));
    fireEvent.click(legend(/1\s*Windows setting/));
    expect(openApp('Taskbar').getByText('One value was skipped.')).toBeVisible();
    closeCard();
    await saveNow();
    expect(receipt()).toHaveTextContent('Taskbar: One value was skipped.');
  });
});

describe('the second look', () => {
  it('says that Endstate waits, while the package manager has its rest', async () => {
    const onCaptureWithout = vi.fn(() => new Promise<never>(() => {}));
    await openSave({ onCaptureWithout, captureStage: 'packaging' });
    switchOff('Notes');
    fireEvent.click(saveButton());
    expect(await screen.findByText('Waiting a few seconds for the package manager…')).toBeVisible();
    expect(screen.queryByText('Packaging your setup…')).toBeNull();
    expect(onCaptureWithout).not.toHaveBeenCalled();
    await waitFor(() => expect(onCaptureWithout).toHaveBeenCalled(), { timeout: 6_000 });
    expect(await screen.findByText('Packaging your setup…')).toBeVisible();
  }, 10_000);

  it('names what is gone although the person wanted it', async () => {
    await openSave({ onCaptureWithout: vi.fn().mockResolvedValue(capture(answerOf([paint]))) });
    switchOff('Notes');
    rested();
    await saveNow();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Saved, but not everything');
    expect(receipt()).toHaveTextContent('2 things that Endstate found before are not in it');
    expect(receipt()).not.toHaveTextContent('you wanted');
    expect(receipt()).toHaveTextContent('Mail and its settings: It was there');
    expect(receipt()).toHaveTextContent('Taskbar: They were there');
  });

  it('keeps the choices when the save fails', async () => {
    await openSave({ onCaptureWithout: vi.fn().mockRejectedValue(new Error('The disk is full')) });
    switchOff('Notes');
    rested();
    fireEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('The disk is full');
    expect(legend(/1\s*left out/)).toBeVisible();
  });
});

describe('"Look again"', () => {
  const refuses = () => vi.fn().mockRejectedValue(new EngineEnvelopeError({ code: 'MANIFEST_VALIDATION_ERROR', message: 'unknown id' } as never));

  it('keeps the choices and the typed name, and names what is no longer there', async () => {
    const onStartCapture = vi.fn().mockResolvedValueOnce(capture()).mockResolvedValue(capture({ appsIncluded: [paint, mail], modulesWithoutApp: [...base.modulesWithoutApp!, { id: 'apps.notes', displayName: 'Notes' }] }));
    await openSave({ onStartCapture, onCaptureWithout: refuses() });
    switchOff('Notes');
    switchOff('Mail', /Save its settings/);
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Save Taskbar' }));
    fireEvent.change(nameField(), { target: { value: 'my own name' } });
    rested();
    fireEvent.click(saveButton());
    await screen.findByText(/The apps on this computer have changed/);
    rested();
    fireEvent.click(screen.getByRole('button', { name: 'Look again' }));
    await screen.findByRole('button', { name: 'Save' });
    expect(onStartCapture).toHaveBeenCalledTimes(2);
    expect(nameField()).toHaveValue('my own name');
    expect(screen.getByTestId('save-no-longer')).toHaveTextContent('You left out Notes. It is no longer on this computer.');
    // Its settings are still here, and nobody left them out.
    expect(legend(/1\s*left out/)).toBeVisible();
    expect(screen.getByTestId('save-turned')).toHaveTextContent('Settings of Notes are in the save now. Before, they were left out with Notes.');
    expect(openApp('Settings of Notes').getByRole('switch', { name: 'Save these settings' })).toBeChecked();
    closeCard();
    fireEvent.click(screen.getByRole('button', { name: 'Leave them out' }));
    expect(screen.queryByTestId('save-turned')).toBeNull();
    expect(legend(/2\s*left out/)).toBeVisible();
    expect(legend(/0\s*with settings/)).toBeVisible();
  });

  const from = (state: string, appsIncluded = [notes, paint, flatpakMail]) => capture({ appsIncluded, discovery: { sources: [{ id: 'flatpak-applications', state }] } });
  const lookNow = async () => {
    rested();
    fireEvent.click(within(screen.getByTestId('save-unread')).getByRole('button', { name: 'Look again' }));
    await screen.findByRole('button', { name: 'Save' });
  };
  /** The person left out Mail, and Flatpak does not answer in the second look. */
  const waits = async (onCaptureWithout = vi.fn()) => {
    const onStartCapture = vi.fn()
      .mockResolvedValueOnce({ ...from('succeeded'), warnings: [{ code: 'store_source_unavailable', message: 'x' }] })
      .mockResolvedValueOnce(from('failed', [notes, paint]))
      .mockResolvedValue(from('succeeded'));
    await openSave({ onStartCapture, onCaptureWithout });
    switchOff('Mail');
    await lookNow();
    expect(screen.getByTestId('save-waiting')).toHaveTextContent('You left out Mail. Endstate can’t say if it is still on this computer. If it comes back, it stays left out.');
    expect(screen.queryByTestId('save-no-longer')).toBeNull();
    return onCaptureWithout;
  };

  it('keeps an app left out while its source fails, and after that', async () => {
    const onCaptureWithout = await waits(vi.fn().mockResolvedValue(from('succeeded', [notes, paint])));
    await lookNow();
    expect(screen.queryByTestId('save-waiting')).toBeNull();
    expect(screen.getByRole('button', { name: 'Mail, left out' })).toBeVisible();
    rested();
    await saveNow();
    expect(onCaptureWithout).toHaveBeenCalledWith(['flatpak:org.example.Mail', 'apps.mail'], []);
  });

  it('writes nothing when that app is back in the answer that would be saved', async () => {
    const onSaveToFile = vi.fn();
    const onCaptureWithout = vi.fn().mockResolvedValue(from('succeeded', [paint, flatpakMail]));
    await waits(onCaptureWithout);
    switchOff('Notes');
    rested();
    fireEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. Mail is here again, and you left it out. Nothing was written.');
    expect(onSaveToFile).not.toHaveBeenCalled();
    expect(within(screen.getByRole('alert')).getByRole('button', { name: 'Look again' })).toBeVisible();
  });

  it('forgets that choice on request', async () => {
    await waits();
    fireEvent.click(screen.getByRole('button', { name: 'Save it if it comes back' }));
    expect(screen.queryByTestId('save-waiting')).toBeNull();
    await lookNow();
    expect(screen.getByRole('button', { name: 'Mail, with settings' })).toBeVisible();
  });

  it('keeps them over a look that fails, and forgets them when the person leaves', async () => {
    const onStartCapture = vi.fn().mockResolvedValueOnce(capture()).mockRejectedValueOnce(new Error('no answer')).mockResolvedValue(capture());
    const { props, rerender } = await openSave({ onStartCapture, onCaptureWithout: refuses() });
    switchOff('Notes');
    rested();
    fireEvent.click(saveButton());
    const lookAgain = await screen.findByRole('button', { name: 'Look again' });
    rested();
    fireEvent.click(lookAgain);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await screen.findByRole('button', { name: 'Save' });
    expect(legend(/1\s*left out/)).toBeVisible();
    rerender(<SaveFlow {...props} open={false} />);
    fireEvent.click(screen.getByTestId('save-flow-back'));
    rested();
    rerender(<SaveFlow {...props} open />);
    await screen.findByRole('button', { name: 'Save' });
    expect(screen.queryByRole('button', { name: /left out/ })).toBeNull();
  });
});

describe('where the copy went', () => {
  const choose = (place: RegExp) => { fireEvent.click(screen.getByRole('button', { name: /^to/ })); fireEvent.click(screen.getByRole('button', { name: place })); };

  it('is the folder that the person chose, and says to copy it off only from the own disk', async () => {
    const onSaveToFile = vi.fn().mockResolvedValueOnce({ saved: true, path: 'E:\\Stick\\Old laptop\\my-computer.endstate', onThisDisk: false }).mockResolvedValue({ saved: true, path: 'C:\\Users\\example\\Desktop\\my-computer.endstate', onThisDisk: true });
    await openSave({ onSaveToFile });
    choose(/^Another folder/);
    await saveNow();
    expect(screen.getByText('In E: › Stick › Old laptop')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save another copy' }));
    await saveNow();
    expect(screen.getByText('In Desktop. Copy it off before you wipe this computer.')).toBeVisible();
  });

  it('is the folder that was written to, also when the folder changed in between', async () => {
    const { props, rerender } = await openSave({ onSaveToFile: vi.fn().mockResolvedValue({ saved: true, path: 'E:\\Saves\\my-computer.endstate' }) });
    rerender(<SaveFlow {...props} folder="Documents › Endstate" />);
    await saveNow();
    expect(screen.getByText('In E: › Saves')).toBeVisible();
  });

  it('does not change by itself when the person signs out', async () => {
    const { props, rerender } = await openSave({ hostedBackupSupported: true, hostedBackupSignedIn: true, hostedBackupSubscriptionStatus: 'active', onOpenHostedBackup: vi.fn(), onPushToHostedBackup: vi.fn() });
    choose(/^Endstate Cloud/);
    rerender(<SaveFlow {...props} hostedBackupSignedIn={false} onPushToHostedBackup={undefined} />);
    expect(screen.getByRole('button', { name: /^to\s*Endstate Cloud/ })).toBeVisible();
    expect(screen.getByText('Endstate Cloud is not ready: sign in first. You can choose another place.')).toBeVisible();
    expect(saveButton()).toBeDisabled();
    choose(/^This computer/);
    expect(saveButton()).toBeEnabled();
  });
});

describe('a name that is taken', () => {
  const folder = (...names: string[]) => {
    const disk = new Set(names);
    return { disk, onIsTaken: vi.fn(async (name: string) => { await new Promise((resolve) => setTimeout(resolve, 5)); return disk.has(name); }) };
  };
  const ask = async (more: Parameters<typeof openSave>[0]) => {
    const view = await openSave(more);
    fireEvent.change(nameField(), { target: { value: 'laptop' } });
    fireEvent.click(saveButton());
    return { ...view, keepBoth: await screen.findByRole('button', { name: 'Keep both' }) };
  };

  it('is asked about also when something is left out', async () => {
    const onCaptureWithout = vi.fn();
    await openSave({ onCaptureWithout, onIsTaken: folder('laptop.endstate').onIsTaken });
    switchOff('Notes');
    fireEvent.change(nameField(), { target: { value: 'laptop' } });
    fireEvent.click(saveButton());
    expect(await screen.findByText('laptop.endstate is already there')).toBeVisible();
    expect(onCaptureWithout).not.toHaveBeenCalled();
  });

  it('moves the focus to the answer that writes over nothing', async () => {
    const { keepBoth } = await ask({ onIsTaken: folder('laptop.endstate').onIsTaken });
    expect(keepBoth).toHaveFocus();
  });

  it('is never written over by "Keep both", whatever number is free', async () => {
    const many = Array.from({ length: 200 }, (_, i) => `laptop-${i + 2}.endstate`);
    const { props, keepBoth } = await ask({ onIsTaken: vi.fn(async (name: string) => ['laptop.endstate', ...many].includes(name)) });
    fireEvent.click(keepBoth);
    await screen.findByRole('heading', { name: 'Saved, but not everything' });
    expect(props.onSaveToFile).toHaveBeenCalledWith(expect.anything(), { fileName: 'laptop-202.endstate', place: 'folder' });
  });

  it('writes nothing when no number is free', async () => {
    const { props, keepBoth } = await ask({ onIsTaken: vi.fn(async (name: string) => name.startsWith('laptop')) });
    fireEvent.click(keepBoth);
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many files have this name');
    expect(props.onSaveToFile).not.toHaveBeenCalled();
  });

  it('is not free when the folder does not answer', async () => {
    let answers = true;
    const { props } = await openSave({ onIsTaken: vi.fn(async () => { if (!answers) throw new Error('gone'); return false; }) });
    answers = false;
    fireEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent("Endstate couldn't look into the folder. Nothing was written");
    expect(props.onSaveToFile).not.toHaveBeenCalled();
  });

  it('writes nothing when the folder stops answering at "Keep both"', async () => {
    let asked = 0;
    const { props, keepBoth } = await ask({ onIsTaken: vi.fn(async (name: string) => { if (name === 'laptop.endstate' && asked++ > 0) throw new Error('gone'); return name === 'laptop.endstate'; }) });
    fireEvent.click(keepBoth);
    expect(await screen.findByRole('alert')).toHaveTextContent("Endstate couldn't look into the folder");
    expect(props.onSaveToFile).not.toHaveBeenCalled();
  });

  it('gives one file for any number of presses', async () => {
    const { onIsTaken } = folder('laptop.endstate');
    const { props, keepBoth } = await ask({ onIsTaken });
    const replace = screen.getByRole('button', { name: 'Replace it' });
    [keepBoth, keepBoth, replace].forEach((button) => fireEvent.click(button));
    await screen.findByRole('heading', { name: 'Saved, but not everything' });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(vi.mocked(props.onSaveToFile).mock.calls.map(([, target]) => target.fileName)).toEqual(['laptop-2.endstate']);
  });
});

describe('a choice for many', () => {
  const shared = answerOf([{ ...notes, moduleIds: ['apps.suite'] }, { ...mail, moduleIds: ['apps.suite'] }], [module('Suite')]);

  it('leaves out only what the filter and the search show, and brings back all of it', async () => {
    await openSave({ onCaptureWithout: vi.fn() });
    fireEvent.click(legend(/3\s*to save/));
    await userEvent.type(screen.getByRole('searchbox'), 'mai');
    fireEvent.click(screen.getByRole('button', { name: 'Leave it out' }));
    await userEvent.clear(screen.getByRole('searchbox'));
    expect(screen.getByRole('button', { name: 'Mail, left out' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Save 2 apps');
    switchOff('Notes');
    fireEvent.click(legend(/2\s*left out/));
    fireEvent.click(screen.getByRole('button', { name: 'Bring them all back' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Save 3 apps');
    expect(screen.queryByRole('button', { name: /left out/ })).toBeNull();
  });

  it('leaves out the apps of a filter, and none of those that it hides', async () => {
    const linux = readOtherSystem({ target: 'linux', actions: [{ id: 'example-notes', plannedAction: 'install' }, { id: 'example-paint', plannedAction: 'install' }] })!;
    await openSave({ ...looks({ configModules: [...base.configModules!.slice(0, 2), module('Paint')] }), onCaptureWithout: vi.fn(), onAskOtherSystems: vi.fn().mockResolvedValue([linux]) });
    fireEvent.click(await screen.findByRole('button', { name: /2\s*install by themselves/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave these 2 out' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Save 1 app');
    expect(screen.getByRole('button', { name: 'Mail, with settings' })).toBeVisible();
  });

  it('has one switch for settings that two apps share, and says so before a press', async () => {
    const onCaptureWithout = vi.fn().mockResolvedValue(capture(answerOf([notes, mail].map((one) => ({ ...one, moduleIds: [] })))));
    await openSave({ ...looks(shared), onCaptureWithout });
    expect(openApp('Notes').getByText('Shared with Mail: the switch counts for both')).toBeVisible();
    closeCard();
    switchOff('Notes', /Save its settings/);
    expect(openApp('Mail').getByRole('switch', { name: /Save its settings/ })).not.toBeChecked();
    closeCard();
    expect(screen.getByRole('button', { name: 'Notes, without its settings' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mail, without its settings' })).toBeVisible();
    rested();
    await saveNow();
    expect(onCaptureWithout).toHaveBeenCalledWith(['apps.suite'], []);
  });

  it('leaves settings that two apps use out once', async () => {
    const onCaptureWithout = vi.fn().mockResolvedValue(capture(answerOf([notes, paint, mail].map((one) => ({ ...one, moduleIds: [] })))));
    await openSave({ ...looks(shared), onCaptureWithout });
    fireEvent.click(legend(/2\s*with settings/));
    fireEvent.click(screen.getByRole('button', { name: 'Leave all settings out' }));
    expect(screen.getByRole('button', { name: 'Notes, without its settings' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mail, without its settings' })).toBeVisible();
    rested();
    await saveNow();
    expect(onCaptureWithout).toHaveBeenCalledWith(['apps.suite'], []);
    expect(receipt()).toHaveTextContent('You left out 2');
    expect(screen.getByText('Settings of Notes')).toBeInTheDocument();
  });
});

describe('another system', () => {
  const linux = (more: object = {}) => readOtherSystem({ target: 'windows', actions: [{ id: 'example-notes', plannedAction: 'install' }, { id: 'example-mail', plannedAction: 'install' }], ...more })!;

  it('is asked when the engine says only after the look that it can answer', async () => {
    let finish!: (result: ReturnType<typeof capture>) => void;
    const { props, rerender } = renderSave({ onStartCapture: vi.fn(() => new Promise<ReturnType<typeof capture>>((resolve) => { finish = resolve; })) });
    const onAskOtherSystems = vi.fn().mockResolvedValue([linux()]);
    rerender(<SaveFlow {...props} onAskOtherSystems={onAskOtherSystems} />);
    await act(async () => finish(capture()));
    expect(await screen.findByRole('group', { name: 'On Windows' })).toBeVisible();
    expect(onAskOtherSystems).toHaveBeenCalledTimes(1);
  });

  it('does not show the answer about an older look', async () => {
    const answers: Array<(systems: OtherSystem[]) => void> = [];
    const onAskOtherSystems = vi.fn(() => new Promise<OtherSystem[]>((resolve) => { answers.push(resolve); }));
    await openSave({ ...looks({ warnings: [{ code: 'winget_source_unavailable', message: 'x' }] }), onAskOtherSystems });
    rested();
    fireEvent.click(screen.getByRole('button', { name: 'Look again' }));
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[0]([linux()]));
    expect(screen.queryByRole('group', { name: 'On Windows' })).toBeNull();
    await act(async () => answers[1]([linux()]));
    expect(screen.getByRole('group', { name: 'On Windows' })).toBeVisible();
  });

  it('counts only the apps that Save writes, and the packages of the distribution on their own', async () => {
    const actions = [
      { id: 'example-notes', plannedAction: 'install' }, { id: 'example-mail', plannedAction: 'install' },
      { id: 'draw', plannedAction: 'install', mapping: { sourceId: 'apt:draw' } }, { id: 'daemon', plannedAction: 'skip', reason: 'unsupported_on_windows', mapping: { sourceId: 'apt:daemon', outcome: 'no_match' } },
    ];
    await openSave({ ...looks({ sourceInventoryCounts: { apt: 5 } }), onCaptureWithout: vi.fn(), onAskOtherSystems: vi.fn().mockResolvedValue([linux({ actions, unmapped: ['apt:tool'], dependencies: ['apt:lib'] })]) });
    const counts = await screen.findByRole('group', { name: 'On Windows' });
    expect(counts).toHaveTextContent('2 install by themselves');
    expect(counts).toHaveTextContent('1 package installs by itself');
    expect(counts).toHaveTextContent('2 packages stay behind');
    expect(counts).toHaveTextContent('2 packages not known');
    switchOff('Notes');
    expect(within(counts).getByRole('button', { name: /1\s*installs by itself/ })).toBeVisible();
  });
});
