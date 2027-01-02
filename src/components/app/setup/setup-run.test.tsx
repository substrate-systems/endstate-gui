import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { SETUP_ROWS, setupRow } from '@/test/setup-rows';
import { GROUP_IDS, type SetupGroup } from './rows';
import { SetupReady } from './setup-ready';
import { runWork } from './setup-work';
import { SetupResult } from './setup-result';
import { leaving } from '@/test/undo-page';
import { UndoPage } from './setup-undo';

type Run = Parameters<typeof runWork>[0];
const Page = (run: Omit<Run, 'title'>) => <SetupReady work={runWork({ title: 'Setting up this computer', ...run })} />;

describe('a run at work', () => {
  const rows = [
    { key: 'a', name: 'Note Stack', state: 'done' as const },
    { key: 'b', name: 'Sound Desk', state: 'busy' as const, word: 'Installing from Nix' },
    { key: 'c', name: 'Tile Maker', state: 'waiting' as const },
    { key: 'd', name: 'Scan Tool', state: 'failed' as const, word: 'The download stopped' },
  ];

  it('says how far it is, which app is at work and the state of each app', () => {
    render(<Page rows={rows} />);
    // Failed is finished too: the run does not come back to it.
    expect(screen.getByText('2 of 4 apps')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Sound DeskInstalling from Nix');
    expect(within(screen.getByRole('group', { name: 'Apps' })).getAllByRole('button').map((item) => item.getAttribute('aria-label'))).toEqual([
      'Note Stack, done', 'Sound Desk, at work', 'Tile Maker, waiting', 'Scan Tool, failed',
    ]);
  });

  it('says that the app at work waits, and does not say that it is being installed', () => {
    render(<Page rows={rows} waits="Waiting for another run of Endstate to finish" />);
    expect(screen.getByRole('status')).toHaveTextContent('Sound DeskWaiting for another run of Endstate to finish');
  });

  it('never calls an app done that the engine passed', () => {
    render(<Page rows={[...rows, { key: 'e', name: 'Photo Box', state: 'skipped' }]} />);
    expect(screen.getByRole('button', { name: /^Photo Box/ })).toHaveAccessibleName('Photo Box, not installed');
    expect(screen.getByText('3 of 5 apps')).toBeVisible();
  });

  it('never says that something works while no app is named', () => {
    render(<Page rows={rows.filter(({ state }) => state === 'waiting')} now="Getting ready" />);
    expect(screen.getByText('0 of 1 app')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Getting ready');
  });

  describe('that takes long', () => {
    const pass = (minutes: number) => act(() => vi.advanceTimersByTime(minutes * 60_000));
    afterEach(() => vi.useRealTimers());
    /** The engine began with the app at 13:00. */
    const at = (key: string, minute: number, hasWindow = true) => rows.map((row) => (row.key === key
      ? { ...row, state: 'busy' as const, word: 'Installing from Winget. Windows may ask for your yes', hasWindow, since: new Date(2026, 0, 5, 13, minute).getTime() } : { ...row, state: 'waiting' as const }));

    it('setup-slow: says since when the app at work installs, and starts again with the next app', () => {
      vi.useFakeTimers({ now: new Date(2026, 0, 5, 13, 0) });
      const { rerender } = render(<Page rows={at('b', 0)} />);
      pass(4);
      // The engine can say the same again, which starts nothing anew.
      rerender(<Page rows={at('b', 0)} />);
      expect(screen.getByRole('status')).toHaveTextContent('Sound DeskInstalling from Winget. Windows may ask for your yes');
      pass(1);
      expect(screen.getByRole('status')).toHaveTextContent('Sound DeskStill installing, since 13:00. If its installer shows a window, answer it there');
      rerender(<Page rows={at('c', 5)} />);
      expect(screen.getByRole('status')).toHaveTextContent('Tile MakerInstalling from Winget. Windows may ask for your yes');
      pass(5);
      expect(screen.getByRole('status')).toHaveTextContent('Tile MakerStill installing, since 13:05.');
    });

    it('speaks of no window where installers have none', () => {
      vi.useFakeTimers({ now: new Date(2026, 0, 5, 13, 0) });
      render(<Page rows={at('b', 0, false)} />);
      pass(6);
      expect(screen.getByRole('status')).toHaveTextContent('Sound DeskStill installing, since 13:00. A large app can take long');
    });

    it('says what it waits for, and not that it installs, while another run has the installers', () => {
      vi.useFakeTimers({ now: new Date(2026, 0, 5, 13, 0) });
      render(<Page rows={at('b', 0)} waits="Waiting for another run of Endstate to finish" />);
      pass(6);
      expect(screen.getByRole('status')).toHaveTextContent('Sound DeskWaiting for another run of Endstate to finish');
    });

    it('says since when an extension or a tool comes, and nothing of it once that one has ended', () => {
      vi.useFakeTimers({ now: new Date(2026, 0, 5, 13, 0) });
      const ended = rows.map((row) => ({ ...row, state: 'done' as const }));
      const { rerender } = render(<Page rows={ended} now="Extensions and tools" nowName="example-tool" nowSince={Date.now()} />);
      pass(4);
      expect(screen.getByRole('status')).toHaveTextContent('example-toolExtensions and tools');
      pass(1);
      expect(screen.getByRole('status')).toHaveTextContent('example-toolStill installing, since 13:00. A large one can take long');
      rerender(<Page rows={ended} now="Extensions and tools" nowName="example-tool" />);
      expect(screen.getByRole('status')).toHaveTextContent('example-toolExtensions and tools');
    });

    it('says nothing of it while no app is at work', () => {
      vi.useFakeTimers({ now: new Date(2026, 0, 5, 13, 0) });
      render(<Page rows={rows.filter(({ state }) => state === 'waiting')} now="Getting ready" />);
      pass(6);
      expect(screen.getByRole('status')).toHaveTextContent('Getting ready');
    });
  });

  it('shows the steps on request', async () => {
    render(<Page rows={rows} steps={<p>nix profile install</p>} />);
    expect(screen.queryByText('nix profile install')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show the steps' }));
    expect(screen.getByText('nix profile install')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Hide the steps' })).toHaveAttribute('aria-expanded', 'true');
  });
});

/** What a person reads in it, without the letters that stand for a missing icon. */
const read = (part: HTMLElement) => {
  const copy = part.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden]').forEach((one) => one.remove());
  return copy.textContent;
};

describe('the result', () => {
  const rows = [
    setupRow('a', 'Note Stack', { group: 'installed', ticked: undefined }),
    setupRow('b', 'Sound Desk', { group: 'failed', ticked: undefined, word: 'The download stopped' }),
    ...SETUP_ROWS.slice(3),
  ];

  it('counts what is ready, shows the failed app first with its reason, and offers to try again', async () => {
    const onTryAgain = vi.fn();
    render(<SetupResult system="Linux" rows={rows} settings={[{ module: 'apps.chat', name: 'Chat Room', says: 'Open it once and close it', warns: false, press: 'Put settings in' }, { module: 'apps.map', name: 'Map Room', says: 'Not in', warns: true }]} onTryAgain={onTryAgain} onDone={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 app is ready to use');
    const left = within(screen.getByRole('region', { name: 'Left for you' }));
    expect(left.getAllByRole('listitem')[0]).toHaveTextContent('Sound DeskThe download stopped');
    await userEvent.click(left.getByRole('button', { name: 'Put settings in: Chat Room' }));
    expect(onTryAgain).toHaveBeenLastCalledWith({ modules: ['apps.chat'] });
    // Two rows are in sight. The button opens a card with the others.
    expect(left.getAllByRole('listitem')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Show 1 more for you' }));
    const card = within(screen.getByRole('dialog', { name: 'Left for you' }));
    expect(card.getAllByRole('listitem').map(read)).toEqual(['Map RoomNot in']);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Try again: Sound Desk' }));
    expect(onTryAgain).toHaveBeenLastCalledWith({ apps: [rows[1]] });
  });

  it('leaves room for the copy of a save with a password, and has one row in sight beside it', () => {
    const settings = [{ module: 'apps.map', name: 'Map Room', says: 'Not in', warns: true }];
    render(<SetupResult system="Linux" rows={rows} settings={settings} copy={<p>A copy of your save</p>} onDone={vi.fn()} />);
    expect(screen.getByText('A copy of your save')).toBeVisible();
    expect(within(screen.getByRole('region', { name: 'Left for you' })).getAllByRole('listitem').map(read)).toEqual([expect.stringContaining('Sound Desk')]);
    expect(screen.getByRole('button', { name: 'Show 1 more for you' })).toBeVisible();
  });

  it('counts what is left when nothing went wrong', () => {
    const waits = (module: string, name: string) => ({ module, name, says: 'Open it once and close it', warns: false, press: 'Put settings in' });
    const { unmount } = render(<SetupResult system="Linux" rows={[rows[0]]} settings={[waits('apps.chat', 'Chat Room'), waits('apps.map', 'Map Room')]} onDone={vi.fn()} />);
    expect(screen.getByText('2 things are left for you')).toBeVisible();
    unmount();
    render(<SetupResult system="Linux" rows={[rows[0]]} settings={[waits('apps.chat', 'Chat Room')]} onDone={vi.fn()} />);
    expect(screen.getByText('1 thing is left for you')).toBeVisible();
  });

  it('has a row for every app that the run was to bring and did not, and no other', () => {
    const isListed = (group: SetupGroup) => {
      const { unmount } = render(<SetupResult system="Linux" rows={[rows[0], setupRow('x', 'Photo Box', { group, ticked: undefined })]} onDone={vi.fn()} />);
      const list = screen.queryByRole('region', { name: 'Left for you' });
      const has = !!list && within(list).queryByText('Photo Box') !== null;
      unmount();
      return has;
    };
    // One line says it for all that wait for a restart.
    expect(GROUP_IDS.filter(isListed)).toEqual(['failed', 'noyes', 'unclear', 'flawed']);
  });

  const only = (...groups: SetupGroup[]) => [rows[0], ...groups.map((group, at) => setupRow(`x${at}`, `App ${at}`, { group, ticked: undefined }))];
  const counts = () => within(screen.getByRole('group', { name: 'The result' })).getAllByRole('button').map((one) => one.textContent);

  it('setup-not-all: has one count for all that did not end well, which leads to them', async () => {
    const onTryAgain = vi.fn();
    render(<SetupResult system="Windows" rows={only('failed', 'noyes')} onTryAgain={onTryAgain} onDone={vi.fn()} />);
    expect(screen.getByText('1 didn’t install, 1 did not get your yes')).toBeVisible();
    expect(counts()).toEqual(['1 installed', '2 left for you']);
    await userEvent.click(screen.getByRole('button', { name: '2 left for you' }));
    await userEvent.click(screen.getByRole('button', { name: 'See what you can do' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Left for you');
    expect(within(screen.getByRole('region', { name: 'Left for you' })).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Try again: App 0', 'Ask again: App 1']);
  });

  it('keeps the name of a count when only one thing went wrong', () => {
    render(<SetupResult system="Windows" rows={only('failed', 'failed')} onDone={vi.fn()} />);
    expect(screen.getByText('2 didn’t install', { selector: 'p' })).toBeVisible();
    expect(counts()).toEqual(['1 installed', '2 didn’t install']);
  });

  it('tries all of one count again at once, from its list', async () => {
    const onTryAgain = vi.fn();
    const failed = only('failed', 'failed', 'noyes');
    render(<SetupResult system="Windows" rows={failed} onTryAgain={onTryAgain} onDone={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: '3 left for you' }));
    await userEvent.click(screen.getByRole('button', { name: 'See what you can do' }));
    await userEvent.click(screen.getByRole('button', { name: 'Try all again' }));
    expect(onTryAgain).toHaveBeenLastCalledWith({ apps: [failed[1], failed[2]], modules: [] });
  });

  it.each([
    ['Windows', 'Restart the computer to finish 2 apps. Choose Restart, not Shut down'],
    ['Linux', 'Restart the computer to finish 2 apps'],
  ])('setup-restart: one line says it for all apps, on %s', (system, line) => {
    render(<SetupResult system={system} rows={only('restart', 'restart')} onDone={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 app is ready to use');
    expect(screen.getByText(line)).toBeVisible();
    expect(counts()).toEqual(['1 installed', '2 need a restart']);
    expect(screen.queryByRole('region', { name: 'Left for you' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Done' })).toBeVisible();
  });

  it('setup-settings-missing: says it, and marks the app whose settings did not come back', () => {
    const app = setupRow('a', 'Note Stack', { group: 'installed', ticked: undefined });
    render(<SetupResult system="Windows" rows={[app]} settings={[
      { module: 'apps.note', name: 'Note Stack', app: app as never, says: 'It was open, so its settings did not come back. Close it first', warns: true, press: 'Try again' },
      { module: 'apps.map', name: 'Map Room', says: 'Keep this save: it has files of this app that a setup does not bring back', warns: false, isFact: true },
    ]} onTryAgain={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByText('Some settings did not come back')).toBeVisible();
    const left = within(screen.getByRole('region', { name: 'Left for you' }));
    expect(left.getAllByRole('listitem').map(read)).toEqual([
      'Note StackIt was open, so its settings did not come back. Close it firstTry again',
      'Map RoomKeep this save: it has files of this app that a setup does not bring back',
    ]);
    expect(counts()).toEqual(['1 installed']);
  });

  it('setup-done: says that all of it is done, and has nothing to press but the end', () => {
    render(<SetupResult system="Windows" rows={[rows[0], setupRow('h', 'Photo Box', { group: 'here', ticked: undefined })]} onDone={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('2 apps are ready to use');
    expect(screen.getByText('The setup did all that you asked')).toBeVisible();
    expect(counts()).toEqual(['1 installed', '1 already here']);
    expect(screen.getByRole('button', { name: 'Done' })).toBeVisible();
  });

  it('setup-left-for-you: leads to the licences, and says how many apps wait for that', () => {
    render(<SetupResult system="Linux" rows={[rows[0], rows[1], ...SETUP_ROWS.filter(({ group }) => group === 'licence')]} onTryAgain={vi.fn()} onChooseMore={vi.fn()} onUndo={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByText(/^The other (one waits|\d+ wait) here until you choose$/)).toBeVisible();
    expect(screen.getByRole('button', { name: /^Go through \d+ licences?$/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo this setup' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Later' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
  });

  it('has one word and one count for the apps that did not come', async () => {
    render(<SetupResult system="Linux" rows={[rows[0], SETUP_ROWS[7], setupRow('x', 'Photo Box', { group: 'unknown', ticked: undefined, note: 'Get it with `example get box`' })]} onDone={vi.fn()} />);
    expect(screen.getByText('2 apps did not come')).toBeVisible();
    expect(within(screen.getByRole('group', { name: 'The result' })).getAllByRole('button').map((one) => one.textContent)).toEqual(['1 installed', '2 stay behind']);
    expect(document.body).not.toHaveTextContent(/not known yet/i);
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByRole('region', { name: 'Stay behind, 2' })).toBeVisible();
    // A command in a sentence of the engine is code on the card.
    await userEvent.click(screen.getByRole('button', { name: /^Photo Box, / }));
    expect(within(screen.getByRole('dialog')).getByText('example get box').tagName).toBe('CODE');
    expect(document.body).not.toHaveTextContent('`');
  });

  it('calls nothing a failure when apps only stayed behind', () => {
    render(<SetupResult system="Linux" rows={[rows[0], SETUP_ROWS[7]]} onDone={vi.fn()} />);
    expect(screen.queryByText(/didn’t|fail/i)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Left for you' })).toBeNull();
    expect(screen.queryByText(/did all that you asked/)).toBeNull();
    expect(screen.getByRole('button', { name: '1 stays behind' })).toBeVisible();
  });

  it('offers the undo of the whole setup, and has no such button without one', async () => {
    const onUndo = vi.fn();
    const { unmount } = render(<SetupResult system="Linux" rows={rows} onUndo={onUndo} onDone={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Undo this setup' }));
    expect(onUndo).toHaveBeenCalled();
    unmount();
    render(<SetupResult system="Linux" rows={rows} onDone={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /undo/i })).toBeNull();
  });
});

describe('a step of the undo', () => {
  it('says what leaves and what comes back, and has its buttons at the end', () => {
    render(<UndoPage step="undo" heading="Undo this setup?" sub="1 app leaves this computer" apps={[{ key: 'a', name: 'Note Stack' }]} buttons={<Button>Undo 1 app</Button>}><p>Settings come back</p></UndoPage>);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Undo this setup?');
    expect(leaving()).toEqual(['Note Stack']);
    expect(screen.getByText('Settings come back')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo 1 app' })).toBeVisible();
  });

  it('shows no empty list of apps', () => {
    render(<UndoPage step="undone" heading="Back to how it was" />);
    expect(screen.queryByRole('group')).toBeNull();
  });
});
