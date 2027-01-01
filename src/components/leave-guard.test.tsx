import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { whileComputerChanges } from '@/lib/computer-state';
import { holdPage } from '@/lib/page-hold';
import { renderWithProviders } from '@/test/test-utils';
import { RecoveryKeyDialog } from './app/auth/recovery-key-dialog';
import { LeaveGuard, mayLeave } from './leave-guard';

type Close = (event: { preventDefault: () => void }) => Promise<void>;
const app = vi.hoisted(() => ({ close: null as unknown, exit: vi.fn(async () => {}) }));
vi.mock('@tauri-apps/plugin-process', () => ({ exit: app.exit }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async (handler: unknown) => { app.close = handler; return () => { app.close = null; }; } }),
}));
vi.mock('@/lib/tauri-bridge', async (original) => ({ ...await original<object>(), isTauriRuntime: () => true, invoke: async () => Array.from({ length: 24 }, (_, at) => `word${at}`).join(' ') }));

/** A run of the engine that ends when the test says so. */
function aRun(command: string, args: string[] = []) {
  let end!: () => void;
  const work = new Promise<void>((resolve) => { end = resolve; });
  void whileComputerChanges(command, args, () => work);
  return async () => { await act(async () => { end(); await work; }); };
}

/** The person presses the cross of the window. */
async function closeWindow() {
  const preventDefault = vi.fn();
  await act(async () => { void (app.close as Close)({ preventDefault }); });
  expect(preventDefault, 'the window went before the person could answer').toHaveBeenCalled();
}

describe('closing the window', () => {
  beforeEach(() => app.exit.mockClear());

  it('close-while-working: asks while a setup is at work, and staying is the usual choice', async () => {
    render(<LeaveGuard />);
    expect(app.close).toBeNull();
    let end!: () => Promise<void>;
    await act(async () => { end = aRun('apply'); });
    await waitFor(() => expect(app.close).not.toBeNull());

    await closeWindow();
    const dialog = await screen.findByRole('dialog', { name: 'Endstate is still at work' });
    expect(dialog).toHaveTextContent('If you close it now, an app or a setting can stay half done.');
    expect(screen.getByRole('button', { name: 'Keep it open' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(app.exit).not.toHaveBeenCalled();

    await closeWindow();
    await userEvent.keyboard('{Escape}');
    expect(app.exit).not.toHaveBeenCalled();

    await closeWindow();
    await userEvent.click(screen.getByRole('button', { name: 'Close anyway' }));
    await waitFor(() => expect(app.exit).toHaveBeenCalledExactlyOnceWith(0));

    await end();
    await waitFor(() => expect(app.close, 'nothing is at work, so the window closes by itself').toBeNull());
  });

  it.each([['a look for a new save', 'capture'], ['a look of Manage', 'scan'], ['a look at what a setup would do', 'plan']])('asks nothing during %s, which changes nothing', async (_what, command) => {
    render(<LeaveGuard />);
    let end!: () => Promise<void>;
    await act(async () => { end = aRun(command); });
    expect(app.close, 'the window closes by itself').toBeNull();
    await expect(mayLeave()).resolves.toBe(true);
    await end();
  });

  it('asks on a page with a recovery key that nobody kept yet, and no longer when it is kept', async () => {
    render(<LeaveGuard />);
    let kept!: () => void;
    act(() => { kept = holdPage(); });
    await waitFor(() => expect(app.close).not.toBeNull());
    await closeWindow();
    expect(await screen.findByRole('dialog', { name: 'Your recovery key is not kept yet' })).toHaveTextContent('When you lose your password, only this key opens your online saves. Keep it in two ways before you close Endstate.');
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(app.exit).not.toHaveBeenCalled();
    act(() => kept());
    await waitFor(() => expect(app.close).toBeNull());
  });

  it('asks again on top of the recovery key when the account is ready while the question stands', async () => {
    const Both = ({ isReady }: { isReady: boolean }) => (
      <>
        <LeaveGuard />
        {isReady && <RecoveryKeyDialog open recoveryKeySavedTo="/home/example/key.txt" email="user@example.com" onContinue={() => {}} />}
      </>
    );
    const making = holdPage('account');
    const { rerender } = renderWithProviders(<Both isReady={false} />);
    await waitFor(() => expect(app.close).not.toBeNull());
    await closeWindow();
    await screen.findByRole('dialog', { name: 'Your account is being made' });
    rerender(<Both isReady />);
    act(() => making());
    await waitFor(() => expect(screen.getAllByRole('dialog', { hidden: true })).toHaveLength(1));
    expect(app.exit).not.toHaveBeenCalled();
    await closeWindow();
    await screen.findByRole('dialog', { name: 'Your recovery key is not kept yet' });
    await userEvent.click(screen.getByRole('button', { name: 'Close anyway' }));
    await waitFor(() => expect(app.exit).toHaveBeenCalledOnce());
  });

  it('takes the question away when the run ends, and the app stays with what became of it', async () => {
    render(<LeaveGuard />);
    let end!: () => Promise<void>;
    await act(async () => { end = aRun('restore'); });
    await waitFor(() => expect(app.close).not.toBeNull());
    await closeWindow();
    await screen.findByRole('dialog');
    await end();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(app.exit).not.toHaveBeenCalled();
  });

  it.each([['apply', ['--dry-run']], ['capture', []], ['saves', ['undo']]])('does not ask during %s %j, which leaves the apps and settings as they are', async (command, args) => {
    render(<LeaveGuard />);
    let end!: () => Promise<void>;
    await act(async () => { end = aRun(command, args); });
    expect(await mayLeave()).toBe(true);
    expect(app.close).toBeNull();
    await end();
  });
});
