import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { whileComputerChanges } from '@/lib/computer-state';
import { LeaveGuard, mayLeave } from './leave-guard';

type Close = (event: { preventDefault: () => void }) => Promise<void>;
const app = vi.hoisted(() => ({ close: null as unknown, exit: vi.fn(async () => {}) }));
vi.mock('@tauri-apps/plugin-process', () => ({ exit: app.exit }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async (handler: unknown) => { app.close = handler; return () => { app.close = null; }; } }),
}));
vi.mock('@/lib/tauri-bridge', async (original) => ({ ...await original<object>(), isTauriRuntime: () => true }));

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

  it('asks while a setup is at work, and staying is the usual choice', async () => {
    render(<LeaveGuard />);
    expect(app.close).toBeNull();
    let end!: () => Promise<void>;
    await act(async () => { end = aRun('apply'); });
    await waitFor(() => expect(app.close).not.toBeNull());

    await closeWindow();
    const dialog = await screen.findByRole('dialog', { name: 'Endstate is still at work' });
    expect(dialog).toHaveTextContent('If you close Endstate now, an app or a setting on this computer can stay half done.');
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
    expect(await mayLeave('close')).toBe(true);
    expect(app.close).toBeNull();
    await end();
  });
});
