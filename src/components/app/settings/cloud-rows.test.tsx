import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, waitFor } from '@/test/test-utils';
import { accountDelete, backupBrowserSession, backupLogout, BackupCommandError } from '@/lib/backup-bridge';
import { openExternal } from '@/lib/tauri-bridge';
import { loadSettings } from '@/settings';
import type { BackupStatusData } from '@/types';
import { CloudRows, type CloudRowsProps } from './cloud-rows';

vi.mock('@/lib/backup-bridge', async (original) => ({
  ...await original<object>(), backupLogout: vi.fn(async () => ({})), accountDelete: vi.fn(async () => ({})), backupBrowserSession: vi.fn(),
}));
vi.mock('@/lib/tauri-bridge', async (original) => ({ ...await original<object>(), openExternal: vi.fn(async () => {}) }));

const STATUS: BackupStatusData = { signedIn: true, issuerUrl: 'https://cloud.example.test', email: 'someone@example.test', subscriptionStatus: 'active', quotaUsedBytes: 512 * 1024 ** 2, quotaTotalBytes: 1024 ** 3 };
const on = { signIn: vi.fn(), useCode: vi.fn(), seeSaves: vi.fn(), copies: vi.fn(), signedOut: vi.fn(), deleted: vi.fn(), authLost: vi.fn(), checkAgain: vi.fn() };

const show = (overrides: Partial<CloudRowsProps> = {}) => renderWithProviders(
  <CloudRows
    settings={loadSettings()} providerKind="endstate-cloud" session="signed-in" status={STATUS} canCopy copies={false}
    onSignIn={on.signIn} onUseCode={on.useCode} onSeeSaves={on.seeSaves} onCopies={on.copies} onSignedOut={on.signedOut} onDeleted={on.deleted} onAuthLost={on.authLost}
    {...overrides}
  />,
);
const button = (name: string) => screen.getByRole('button', { name });

describe('Endstate Cloud in the settings', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('settings: leads a person who is not signed in to the form, and to the one for a purchase code', async () => {
    show({ session: 'signed-out', status: null });
    expect(screen.getByText('You are not signed in')).toBeInTheDocument();
    await userEvent.click(button('Sign in'));
    expect(on.signIn).toHaveBeenCalledOnce();
    await userEvent.click(button('Use it'));
    expect(on.useCode).toHaveBeenCalledOnce();
    // Nothing can be copied to a place that nobody signed in to.
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('settings: has a row each for the copies, the space, the plan and the account', async () => {
    show();
    expect(screen.getByText('Signed in as someone@example.test')).toBeInTheDocument();
    const copies = screen.getByRole('switch', { name: 'Copy each save to Endstate Cloud' });
    expect(copies).not.toBeChecked();
    await userEvent.click(copies);
    expect(on.copies).toHaveBeenCalledWith(true);
    expect(screen.getByText('512.0 MB of 1.00 GB used')).toBeInTheDocument();
    await userEvent.click(button('See your saves'));
    expect(on.seeSaves).toHaveBeenCalledOnce();
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('promises no copies that the engine or the plan does not allow', () => {
    const { unmount } = show({ canCopy: false });
    expect(screen.queryByRole('switch')).toBeNull();
    unmount();
    show({ status: { ...STATUS, subscriptionStatus: 'cancelled' } });
    expect(screen.getByRole('switch')).toHaveAccessibleDescription('Not without an active plan');
  });

  it('invents no space and no plan that the service did not name', () => {
    show({ status: { signedIn: true, issuerUrl: 'https://cloud.example.test', email: 'someone@example.test' } });
    expect(screen.getByText('Your saves, and their older versions')).toBeInTheDocument();
    expect(screen.queryByText(/ used$/)).toBeNull();
    expect(screen.getByText('You have no plan')).toBeInTheDocument();
  });

  it('names no plan and no purchase code for a service that is not Endstate Cloud', () => {
    const { unmount } = show({ providerKind: 'self-hosted', status: { ...STATUS, subscriptionStatus: 'none' } });
    expect(screen.getByText('Signed in as someone@example.test')).toBeInTheDocument();
    expect(button('Sign out')).toBeInTheDocument();
    expect(button('Delete it')).toBeInTheDocument();
    expect(screen.queryByText('Your plan')).toBeNull();
    expect(screen.queryByText(/Endstate Cloud/)).toBeNull();
    unmount();

    show({ providerKind: 'unknown', session: 'signed-out', status: null });
    expect(screen.getByText('Backup service')).toBeInTheDocument();
    expect(screen.queryByText('A purchase code')).toBeNull();
    expect(screen.queryByText(/Endstate Cloud|self-hosted/i)).toBeNull();
  });

  it('claims neither signed in nor signed out while nobody knows it', async () => {
    const { unmount } = show({ session: 'checking', status: null });
    expect(screen.getByText('Finding out whether you are signed in')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    unmount();

    show({ session: 'checking', status: null, onCheckAgain: on.checkAgain });
    expect(screen.getByText('Endstate could not find out whether you are signed in')).toBeInTheDocument();
    await userEvent.click(button('Try again'));
    expect(on.checkAgain).toHaveBeenCalledOnce();
  });

  it('signs out, and tells the app only after the engine did it', async () => {
    let done!: () => void;
    vi.mocked(backupLogout).mockReturnValueOnce(new Promise((resolve) => { done = () => resolve({} as never); }));
    show();
    await userEvent.click(button('Sign out'));
    expect(on.signedOut).not.toHaveBeenCalled();
    done();
    await waitFor(() => expect(on.signedOut).toHaveBeenCalledOnce());
  });

  it('stays signed in when the engine could not sign out', async () => {
    vi.mocked(backupLogout).mockRejectedValueOnce(new Error('no answer'));
    show();
    await userEvent.click(button('Sign out'));
    await waitFor(() => expect(button('Sign out')).not.toHaveAttribute('aria-busy'));
    expect(on.signedOut).not.toHaveBeenCalled();
  });

  it('opens the page of the account in the browser with its key', async () => {
    vi.mocked(backupBrowserSession).mockResolvedValueOnce({ sessionToken: 'invented', accountUrl: 'https://account.example.test/plan' } as never);
    show();
    await userEvent.click(button('Manage it'));
    await waitFor(() => expect(openExternal).toHaveBeenCalledExactlyOnceWith('https://account.example.test/plan?session=invented'));
  });

  it('asks the person to sign in again when the session ended meanwhile', async () => {
    vi.mocked(backupBrowserSession).mockRejectedValueOnce(new BackupCommandError({ code: 'AUTH_REQUIRED', message: 'ended' } as never));
    show();
    await userEvent.click(button('Manage it'));
    await waitFor(() => expect(on.authLost).toHaveBeenCalledOnce());
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('deletes the account only after the person typed its email', async () => {
    show();
    await userEvent.click(button('Delete it'));
    const dialog = screen.getByRole('dialog');
    expect(accountDelete).not.toHaveBeenCalled();
    await userEvent.type(screen.getByRole('textbox'), 'someone@example.test');
    const confirm = [...dialog.querySelectorAll('button')].find((one) => /delete/i.test(one.textContent ?? ''))!;
    await userEvent.click(confirm);
    await waitFor(() => expect(on.deleted).toHaveBeenCalledOnce());
  });
});
