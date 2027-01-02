import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { runEndstateStreaming } from '@/e2e/mock-engine';
import type { SaveScene } from '@/e2e/mock-saves';
import { whileComputerChanges } from '@/lib/computer-state';
import type { AppSettings } from '@/settings';
import { SetupHistoryContext, type SetupDone, type SetupHistory } from '@/lib/setups-done';
import { HistoryScreen } from './history-screen';

const globals = window as any;
const asked: string[] = [];
/** What the engine answers instead of the scene, for one command. */
let instead: ((line: string) => { data?: unknown; error?: unknown } | undefined) | null = null;

/** A command whose answer waits, as long as the engine works on it. */
let held: { line: string; until: Promise<void>; release: () => void } | null = null;

beforeEach(() => {
  asked.length = 0;
  instead = null;
  held = null;
  globals.__ENDSTATE_E2E_MANAGE__ = 'usual';
  globals.__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateStreaming: async (settings: AppSettings, command: string, args: string[], ...rest: [any, any]) => {
      const line = [command, ...args].join(' ');
      asked.push(line);
      if (held?.line === line) await held.until;
      const other = instead?.(line);
      if (other) return { exitCode: 0, envelope: { success: !other.error, data: other.data ?? null, error: other.error ?? null } };
      return runEndstateStreaming(settings, command, args, ...rest);
    },
  };
});
afterEach(async () => {
  // A command that goes on would keep the next test from changing the save.
  await act(async () => { held?.release(); });
  for (const key of Object.keys(globals)) if (key.startsWith('__ENDSTATE_') || key.startsWith('__endstate_')) delete globals[key];
});

function open(scene: SaveScene, around: SetupHistory | null = null) {
  globals.__ENDSTATE_E2E_SAVES__ = scene;
  const [onBack, onSave] = [vi.fn(), vi.fn()];
  renderWithProviders(
    <SetupHistoryContext.Provider value={around}><HistoryScreen settings={{} as AppSettings} rowOf={() => undefined} onSave={onSave} onBack={onBack} /></SetupHistoryContext.Provider>,
  );
  return { onBack, onSave };
}

const heading = (level: number, name: string) => screen.findByRole('heading', { level, name });
const entries = () => within(within(screen.getByRole('navigation', { name: 'What changed' })).getByRole('list')).getAllByRole('button');
const titles = () => entries().map((entry) => entry.querySelector('span > span')!.textContent);
const press = async (name: string) => { await act(async () => { await userEvent.click(screen.getByRole('button', { name })); }); };

describe('the history', () => {
  it('history-saves: begins with the newest save and shows what each one changed', async () => {
    open('history');
    expect(await heading(1, 'What changed')).toHaveFocus();
    await heading(2, 'Updated 2 apps');
    expect(titles()).toEqual(['Updated 2 apps', 'Saved 1 change', 'Saved 1 change', 'Saved this computer', 'Saved this computer']);
    expect(entries()[1]).toHaveTextContent(/by itself\. Undone$/);
    expect(screen.getByText('Your save now')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(expect.arrayContaining([expect.stringMatching(/Cedar Notes4\.1 to 4\.2$/)]));
    await userEvent.click(entries()[3]);
    await heading(2, 'Saved this computer');
    expect(screen.queryByText('Your save now')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('says that the file of the person is older than the save, with a button for a new one', async () => {
    const { onSave } = open('history');
    await heading(2, 'Updated 2 apps');
    expect(screen.getByTestId('only-here')).toHaveTextContent('Only this computer has what changed since your file from 1 Jan 2025. Save this computer');
    expect(screen.queryByText('Kept on this computer')).toBeNull();
    await press('Save this computer');
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('takes back the newest change, and says that the apps stay as they are', async () => {
    open('history');
    await heading(2, 'Updated 2 apps');
    expect(screen.getByText('Undo changes only your save. The apps on this computer stay as they are.')).toBeInTheDocument();
    await press('Undo');
    expect(asked).toContain('saves undo --id update-1');
    expect(await screen.findByText('Undone. Your save is as it was before.')).toBeInTheDocument();
    expect(await heading(1, 'What changed')).toHaveFocus();
    await waitFor(() => expect(entries()[0]).toHaveTextContent(/\. Undone$/));
    expect(screen.queryByText('Your save now')).toBeNull();
  });

  it('shows what going back changes, and does nothing before the second press', async () => {
    open('history');
    await heading(2, 'Updated 2 apps');
    await userEvent.click(entries()[3]);
    await press('Go back to this save');
    const dialog = await screen.findByRole('dialog', { name: /^Go back to your save of 1 Jan 2025, / });
    expect(within(dialog).getAllByRole('heading', { level: 3 }).map((one) => one.textContent)).toEqual(['Leave your save, 1', 'Become another version, 2', 'Settings become the ones of that save, 1']);
    expect(asked.filter((one) => one.startsWith('saves undo'))).toEqual(['saves undo --id update-1 --to by-hand-2 --dry-run']);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Go back to this save' })).toHaveFocus();

    await press('Go back to this save');
    await act(async () => { await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Go back to this save' })); });
    expect(asked).toContain('saves undo --id update-1 --to by-hand-2');
    await waitFor(() => expect(screen.getByText('Your save now')).toBeInTheDocument());
    await heading(2, 'Saved this computer');
    expect(entries().slice(0, 3).every((entry) => entry.textContent!.endsWith('. Undone'))).toBe(true);
    expect(await heading(1, 'What changed')).toHaveFocus();
  });

  it.each([
    ['takes back a change', 'saves undo --id update-1', async () => { await press('Undo'); }],
    ['goes back to a save', 'saves undo --id update-1 --to by-hand-2', async () => {
      await userEvent.click(entries()[3]);
      await press('Go back to this save');
      const dialog = await screen.findByRole('dialog');
      await act(async () => { await userEvent.click(within(dialog).getByRole('button', { name: 'Go back to this save' })); });
    }],
  ])('keeps the focus on the title while the engine %s, and after it', async (_, line, begin) => {
    let release = () => {};
    const until = new Promise<void>((resolve) => { release = resolve; });
    held = { line, until, release };
    open('history');
    await heading(2, 'Updated 2 apps');
    await begin();
    expect(asked).toContain(line);
    const title = screen.getByRole('heading', { level: 1, name: 'What changed' });
    await waitFor(() => expect(title).toHaveFocus());

    // From here on nothing may move it, not even for a moment.
    const lost = vi.fn();
    title.addEventListener('blur', lost);
    await act(async () => { release(); });
    await waitFor(() => expect(entries()[0]).toHaveTextContent(/\. Undone$/));
    expect(title).toHaveFocus();
    expect(lost).not.toHaveBeenCalled();
  });

  it('takes nothing back when there is a newer save, and reads the list again', async () => {
    open('history');
    await heading(2, 'Updated 2 apps');
    instead = (line) => (line.startsWith('saves undo') ? { error: { code: 'SAVE_NOT_NEWEST', message: 'There is a newer save.', remediation: 'Look at the list of saves again.' } } : undefined);
    const lists = asked.filter((one) => one === 'saves list').length;
    await press('Undo');
    expect(await screen.findByText('Nothing was taken back: There is a newer save.')).toBeInTheDocument();
    expect(asked.filter((one) => one === 'saves list').length).toBeGreaterThan(lists);
    expect(screen.getByText('Your save now')).toBeInTheDocument();
  });

  it('says what to do about a save that is gone, without a command, and reads the list again', async () => {
    open('history');
    await heading(2, 'Updated 2 apps');
    await userEvent.click(entries()[3]);
    instead = (line) => (line.startsWith('saves undo') ? { error: { code: 'SAVE_NOT_KEPT', message: 'Endstate cannot go back to this save.', remediation: 'Run \'endstate saves list\' and choose a save with "canGoBack": true.' } } : undefined);
    const lists = asked.filter((one) => one === 'saves list').length;
    await press('Go back to this save');
    expect(await screen.findByText('Nothing was taken back: Endstate cannot go back to this save. Choose another save in the list.')).toBeInTheDocument();
    await waitFor(() => expect(asked.filter((one) => one === 'saves list').length).toBeGreaterThan(lists));
    expect(document.body).not.toHaveTextContent(/endstate saves|canGoBack/);
  });

  it('lets nobody change the save while an update runs, and says why', async () => {
    open('history');
    await heading(2, 'Updated 2 apps');
    let end = () => {};
    act(() => { void whileComputerChanges('install-updates', [], () => new Promise<void>((resolve) => { end = resolve; })); });
    expect(await screen.findByText('You can change your save when Endstate is done with your apps')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await act(async () => end());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled());
  });

  it('history-empty: says so when nothing is in it yet, and leads to the first step', async () => {
    const { onSave } = open('first');
    await heading(1, 'Nothing has changed yet');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByText('What Endstate saves and sets up shows here')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Set up this computer' }), 'nobody around it can set up').toBeNull();
    await press('Save this computer');
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('history-not-read: never calls a list empty that it could not read, and reads it again', async () => {
    instead = (line) => (line === 'saves list' ? { error: { code: 'SAVES_DAMAGED', message: 'The list of saves is damaged.' } } : undefined);
    open('history');
    expect(await heading(1, 'The history can’t be read')).toHaveFocus();
    expect(screen.getByText('Your apps and your saves are as they were')).toBeVisible();
    expect(screen.getByText(/The list of saves is damaged\./)).toBeVisible();
    await press('Try again');
    expect(await screen.findByRole('button', { name: 'Try again' })).not.toHaveAttribute('aria-busy');
    instead = null;
    await press('Try again');
    await heading(2, 'Updated 2 apps');
    expect(await heading(1, 'What changed')).toHaveFocus();
  });

  it('names what a save by hand could not read', async () => {
    instead = (line) => (line === 'saves list' ? {
      data: {
        unanswered: [], settings: 'by_hand',
        history: [{ id: 'a', kind: 'by_hand', madeAt: '2031-05-04T09:00:00Z', apps: 3, changes: [], current: true, notChecked: { settings: [{ module: 'apps.example-notes', name: 'Example Notes', savedIn: 'b' }] } }],
      },
    } : undefined);
    open('history');
    expect(await screen.findByText('The settings of “Example Notes” could not be read. An earlier save still has them.')).toBeInTheDocument();
  });

  it('goes back with Escape, and not while a dialog is open', async () => {
    const { onBack } = open('history');
    await heading(2, 'Updated 2 apps');
    await userEvent.click(entries()[3]);
    await press('Go back to this save');
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    expect(onBack).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

const setup = (more: Partial<SetupDone> = {}): SetupDone => ({
  id: 'folder-2', runId: 'run-2', name: 'desk', at: '2031-05-04T09:00:00Z', installed: 2, restored: true, settingsOf: ['Cedar Notes', 'Fern Mail'],
  apps: [{ name: 'Maple Chat', ref: 'org.example.Maple', source: 'flatpak' }, { name: 'Cedar Notes', ref: 'cedar', source: 'nix' }], ...more,
});
const older = setup({ id: 'folder-1', runId: 'run-1', name: 'old save', at: '2001-01-01T09:00:00Z' });
const ran = (setups: SetupDone[], more: Partial<SetupHistory> = {}) => {
  const around = { read: vi.fn(async () => setups), canRemoveApps: true, isBusy: false, onUndo: vi.fn(), onSetUp: vi.fn(), onOpenAgain: vi.fn(), ...more };
  return around;
};
const steps = () => within(screen.getByRole('region', { name: /^Set up/ })).getAllByRole('listitem').map((item) => Array.from(item.children, (part) => part.textContent));

describe('the setups in the history', () => {
  it('history: shows each setup among the saves by its time, and what it did', async () => {
    const around = ran([setup(), older]);
    open('history', around);
    await heading(2, 'Set up from desk');
    expect(titles()).toEqual(['Set up from desk', 'Updated 2 apps', 'Saved 1 change', 'Saved 1 change', 'Saved this computer', 'Saved this computer', 'Set up from “old save”']);
    expect(entries()[0]).toHaveTextContent(/, 2 apps$/);
    expect(steps()).toEqual([
      ['Cedar Notes', 'Installed from Nix, with its settings'],
      ['Fern Mail', 'Settings put in place'],
      ['Maple Chat', 'Installed from Flatpak'],
    ]);
    await press('Undo this setup');
    expect(around.onUndo).toHaveBeenCalledWith(expect.objectContaining({ runId: 'run-2' }));
  });

  it('history: has an icon for each app, and none for an extension or a tool', async () => {
    const additions = [{ kind: 'npm', name: 'example-lint' }, { kind: 'vscode', name: 'example.reader' }];
    open('history', ran([setup({ additions, settingsOf: ['Cedar Notes'] }), setup({ id: 'folder-1', runId: 'run-1', name: 'tools', at: '2001-01-01T09:00:00Z', installed: 0, apps: [], settingsOf: [], restored: false, additions })]));
    await heading(2, 'Set up from desk');
    expect(steps().map(([name]) => name)).toEqual(['Cedar Notes', 'example-lint', 'example.reader', 'Maple Chat']);
    expect(screen.getByTestId('history-apps').children).toHaveLength(2);
    await userEvent.click(entries()[entries().length - 1]);
    expect(steps().map(([name]) => name)).toEqual(['example-lint', 'example.reader']);
    expect(screen.queryByTestId('history-apps')).toBeNull();
  });

  it('history: opens the setup with the undo, and not a later try that changed nothing', async () => {
    const around = ran([setup({ id: 'folder-3', runId: 'run-3', installed: 0, apps: [], restored: false, settingsOf: [] }), setup(), older]);
    open('first', around);
    await heading(2, 'Set up from desk');
    expect(entries()[0]).toHaveTextContent(/, nothing new$/);
    expect(entries()[1]).toHaveAttribute('aria-pressed', 'true');
    await press('Undo this setup');
    expect(around.onUndo).toHaveBeenCalledWith(expect.objectContaining({ runId: 'run-2' }));
    await userEvent.click(entries()[0]);
    expect(screen.getByText('Nothing was installed, so there is nothing to undo')).toBeVisible();
  });

  it('history: strikes only the settings when the apps of an undone setup stay', async () => {
    open('first', ran([setup({ undone: 'settings' })], { canRemoveApps: false }));
    await heading(2, 'Set up from desk');
    expect(entries()[0]).toHaveTextContent(/\. Settings undone$/);
    const struck = Array.from(screen.getByRole('region', { name: /^Set up/ }).querySelectorAll('s'), (part) => part.textContent);
    expect(struck).toEqual(['with its settings', 'Settings put in place']);
    expect(steps()).toContainEqual(['Cedar Notes', 'Installed from Nix, with its settings (undone)']);
    expect(steps()).toContainEqual(['Maple Chat', 'Installed from Flatpak']);
  });

  it('history: takes setups back from the newest one, past those that went back already', async () => {
    open('first', ran([setup({ undone: 'all' }), setup({ id: 'b', runId: 'b', name: 'middle' }), older]));
    await heading(2, 'Set up from desk');
    expect(entries()[0]).toHaveTextContent(/, 2 apps\. Undone$/);
    expect(screen.queryByRole('button', { name: 'Undo this setup' })).toBeNull();
    await userEvent.click(entries()[1]);
    expect(screen.getByRole('button', { name: 'Undo this setup' })).toBeEnabled();
    await userEvent.click(entries()[2]);
    expect(screen.queryByRole('button', { name: 'Undo this setup' })).toBeNull();
    expect(screen.getByText('The setups after this one go back first')).toBeVisible();
  });

  it('history: on a computer that cannot remove apps, offers the settings alone, and only when some came', async () => {
    const around = ran([setup({ restored: false, settingsOf: [] }), older], { canRemoveApps: false });
    open('first', around);
    await heading(2, 'Set up from desk');
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
    await userEvent.click(entries()[1]);
    await press('Undo the settings');
    expect(around.onUndo).toHaveBeenCalledWith(expect.objectContaining({ runId: 'run-1' }));
  });

  it('history: lets nobody undo a setup while Endstate changes the computer', async () => {
    open('first', ran([setup()], { isBusy: true }));
    await heading(2, 'Set up from desk');
    expect(screen.getByRole('button', { name: 'Undo this setup' })).toBeDisabled();
    expect(screen.getByText('You can undo this when Endstate is done with your apps')).toBeVisible();
  });

  it.each([[true, 'Open this save again', true], [false, 'Choose the save', false]])('history-cut-off: opens the save again, with the file there: %s', async (saveIsThere, button, canRemoveApps) => {
    const cutOff = setup({ unfinished: true, saveIsThere, ...(!saveIsThere && { restored: undefined }) });
    const around = ran([cutOff], { canRemoveApps });
    open('first', around);
    await heading(2, 'Set up from desk');
    expect(screen.getByText(saveIsThere ? 'Open the save again to bring the rest. What is here is left alone. Some settings may have come back already'
      : 'Choose the save to bring the rest. What is here is left alone. Some settings may have come back already. “Undo changes”, on the page with your saves, shows what can go back')).toBeVisible();
    expect(!!screen.queryByRole('button', { name: 'Undo this setup' })).toBe(canRemoveApps);
    await press(button);
    expect(around.onOpenAgain).toHaveBeenCalledWith(cutOff);
  });

  it('history-cut-off: says of one with a later setup why it has no undo, beside the way back to its save', async () => {
    const around = ran([setup(), { ...older, unfinished: true, saveIsThere: true }]);
    open('first', around);
    await heading(2, 'Set up from desk');
    await userEvent.click(entries()[1]);
    expect(screen.queryByRole('button', { name: 'Undo this setup' })).toBeNull();
    expect(screen.getByText('The setups after this one go back first. Open the save again to bring the rest. What is here is left alone. Some settings may have come back already')).toBeVisible();
    await press('Open this save again');
    expect(around.onOpenAgain).toHaveBeenCalledWith(expect.objectContaining({ runId: 'run-1' }));
  });

  it('history: opens the setup that a person came back to', async () => {
    open('history', ran([setup(), older], { runId: 'run-1' }));
    await heading(2, 'Set up from “old save”');
  });

  it('history: shows the setups when the saves cannot be read, and the saves when the setups cannot', async () => {
    instead = (line) => (line === 'saves list' ? { error: { code: 'SAVES_DAMAGED', message: 'The list of saves is damaged.' } } : undefined);
    const around = ran([setup()]);
    open('history', around);
    await heading(2, 'Set up from desk');
    expect(screen.getByText('Your saves can’t be read')).toBeVisible();
    instead = null;
    vi.mocked(around.read).mockRejectedValue(new Error('no folder'));
    await press('Try again');
    await heading(2, 'Updated 2 apps');
    expect(await screen.findByText('The setups can’t be read')).toBeVisible();
    expect(screen.queryByText('Your saves can’t be read')).toBeNull();
  });

  it('history-empty: leads to a setup', async () => {
    const around = ran([]);
    open('first', around);
    await heading(1, 'Nothing has changed yet');
    await press('Set up this computer');
    expect(around.onSetUp).toHaveBeenCalledOnce();
  });
});
