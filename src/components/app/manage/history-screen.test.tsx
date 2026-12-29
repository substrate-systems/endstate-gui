import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { runEndstateStreaming } from '@/e2e/mock-engine';
import type { SaveScene } from '@/e2e/mock-saves';
import { whileComputerChanges } from '@/lib/computer-state';
import type { AppSettings } from '@/settings';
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

function open(scene: SaveScene) {
  globals.__ENDSTATE_E2E_SAVES__ = scene;
  const [onBack, onSave] = [vi.fn(), vi.fn()];
  renderWithProviders(<HistoryScreen settings={{} as AppSettings} rowOf={() => undefined} onSave={onSave} onBack={onBack} />);
  return { onBack, onSave };
}

const heading = (level: number, name: string) => screen.findByRole('heading', { level, name });
const entries = () => within(within(screen.getByRole('navigation', { name: 'Saves' })).getByRole('list')).getAllByRole('button');
const titles = () => entries().map((entry) => entry.querySelector('span > span')!.textContent);
const press = async (name: string) => { await act(async () => { await userEvent.click(screen.getByRole('button', { name })); }); };

describe('the history', () => {
  it('begins with the newest save and shows what each one changed', async () => {
    open('history');
    expect(await heading(1, 'What changed')).toHaveFocus();
    await heading(2, 'Updated 2 apps');
    expect(titles()).toEqual(['Updated 2 apps', 'Saved 1 change', 'Saved 1 change', 'Saved this computer', 'Saved this computer']);
    expect(entries()[1]).toHaveTextContent(/by itself, undone$/);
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
    await waitFor(() => expect(entries()[0]).toHaveTextContent(/, undone$/));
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
    expect(entries().slice(0, 3).every((entry) => entry.textContent!.endsWith(', undone'))).toBe(true);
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
    await waitFor(() => expect(entries()[0]).toHaveTextContent(/, undone$/));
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

  it('says so when nothing was saved yet', async () => {
    open('first');
    await heading(1, 'Nothing has changed yet');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save this computer' })).toBeVisible();
  });

  it('never calls a list empty that it could not read', async () => {
    open('damaged');
    await heading(1, 'The history could not be read');
    expect(screen.getByText('The list of saves on this computer is damaged. Save this computer again. The older saves are not deleted.')).toBeInTheDocument();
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
