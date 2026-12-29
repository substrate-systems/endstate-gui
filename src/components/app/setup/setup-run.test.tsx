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

  it('has a line that is as full as what the engine finished, and says nothing of its own', () => {
    const { rerender } = render(<Page rows={rows} />);
    const line = screen.getByTestId('run-line');
    expect(line).toHaveAttribute('aria-hidden', 'true');
    expect(line.querySelector('[data-done]')).toHaveStyle({ transform: 'scaleX(0.5)' });
    // Between two apps nothing is at work, and the line is as full as before.
    rerender(<Page rows={rows.map((row) => (row.state === 'busy' ? { ...row, state: 'waiting' as const } : row))} />);
    expect(screen.getByTestId('run-line').children).toHaveLength(1);
    expect(screen.getByTestId('run-line').querySelector('[data-done]')).toHaveStyle({ transform: 'scaleX(0.5)' });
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
    const NOTE = /This can take several minutes\. Answer if your computer asks for permission\./;
    const pass = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000));
    afterEach(() => vi.useRealTimers());

    it('says after half a minute with one app that this can be, and starts again with the next app', () => {
      vi.useFakeTimers();
      const page = (at: string) => <Page rows={rows.map((row) => ({ ...row, state: row.key === at ? 'busy' as const : 'waiting' as const }))} />;
      const { rerender } = render(page('b'));
      pass(29);
      // The engine can say the same again, which starts nothing anew.
      rerender(page('b'));
      expect(screen.getByRole('status')).not.toHaveTextContent(NOTE);
      pass(1);
      expect(screen.getByRole('status')).toHaveTextContent(NOTE);
      rerender(page('c'));
      expect(screen.getByRole('status')).not.toHaveTextContent(NOTE);
      pass(30);
      expect(screen.getByRole('status')).toHaveTextContent(NOTE);
    });

    it('says nothing of it while no app is at work', () => {
      vi.useFakeTimers();
      render(<Page rows={rows.filter(({ state }) => state === 'waiting')} now="Getting ready" />);
      pass(60);
      expect(screen.getByRole('status')).not.toHaveTextContent(NOTE);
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
    // Two rows are in sight. The button leads to all of them.
    await userEvent.click(screen.getByRole('button', { name: 'Show 1 more for you' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Left for you');
    await userEvent.click(screen.getByRole('button', { name: 'Put settings in: Chat Room' }));
    expect(onTryAgain).toHaveBeenLastCalledWith({ modules: ['apps.chat'] });
    await userEvent.click(screen.getByRole('button', { name: 'Try again: Sound Desk' }));
    expect(onTryAgain).toHaveBeenLastCalledWith({ apps: [rows[1]] });
  });

  it('has a row for every app that the run was to bring and did not, and no other', () => {
    const isListed = (group: SetupGroup) => {
      const { unmount } = render(<SetupResult system="Linux" rows={[rows[0], setupRow('x', 'Photo Box', { group, ticked: undefined })]} onDone={vi.fn()} />);
      const list = screen.queryByRole('region', { name: 'Left for you' });
      const has = !!list && within(list).queryByText('Photo Box') !== null;
      unmount();
      return has;
    };
    expect(GROUP_IDS.filter(isListed)).toEqual(['failed', 'noyes', 'unclear', 'restart', 'flawed']);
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
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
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
