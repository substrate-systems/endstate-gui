import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, waitFor } from '@/test/test-utils';
import { backupLogin, backupRecover, BackupCommandError } from '@/lib/backup-bridge';
import { loadSettings } from '@/settings';
import { AuthPane } from './auth-pane';

vi.mock('@/lib/backup-bridge', async (original) => ({ ...await original<object>(), backupLogin: vi.fn(), backupRecover: vi.fn() }));

const onAuthenticated = vi.fn();
const show = (props: Partial<React.ComponentProps<typeof AuthPane>> = {}) => renderWithProviders(<AuthPane settings={loadSettings()} onAuthenticated={onAuthenticated} {...props} />);
const button = (name: string) => screen.getByRole('button', { name });
const email = () => screen.getByLabelText('Email');
const password = () => screen.getByLabelText('Password');

describe('the form for signing in', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('sign-in: is there at once, with the ways to an account and to a new password below it', async () => {
    vi.mocked(backupLogin).mockResolvedValueOnce({ email: 'someone@example.test' } as never);
    show();
    expect(screen.getByRole('heading', { name: 'Sign in to Endstate Cloud', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Your saves are there on any computer where you sign in')).toBeInTheDocument();
    expect(button('Make an account')).toBeInTheDocument();
    expect(button('I forgot my password')).toBeInTheDocument();

    await userEvent.type(email(), ' someone@example.test ');
    await userEvent.type(password(), 'an invented password{Enter}');
    expect(backupLogin).toHaveBeenCalledExactlyOnceWith(expect.anything(), { email: 'someone@example.test', passphrase: 'an invented password' });
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith({ kind: 'signed-in', data: { email: 'someone@example.test' } }));
  });

  it('sign-in: says which field is missing, and goes there', async () => {
    show();
    await userEvent.click(button('Sign in'));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email address');
    expect(email()).toHaveFocus();
    await userEvent.type(email(), 'someone@example.test');
    await userEvent.click(button('Sign in'));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your password');
    expect(password()).toHaveFocus();
    expect(backupLogin).not.toHaveBeenCalled();
  });

  it('sign-in: sends one request for two presses, and says what was wrong with it', async () => {
    let fail!: () => void;
    vi.mocked(backupLogin).mockReturnValueOnce(new Promise((_, reject) => { fail = () => reject(new BackupCommandError({ code: 'AUTH_REQUIRED', message: 'raw' })); }));
    show();
    await userEvent.type(email(), 'someone@example.test');
    await userEvent.type(password(), 'wrong{Enter}{Enter}');
    expect(backupLogin).toHaveBeenCalledTimes(1);
    expect(button('Sign in')).toHaveAttribute('aria-busy', 'true');
    fail();
    expect(await screen.findByRole('alert')).toHaveTextContent("Email or password doesn't match.");
    expect(button('Sign in')).toBeEnabled();
    await userEvent.click(button('Choose a new password'));
    expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
  });

  it('sign-in: has the same form for a new password, and it waits for the 24 words', async () => {
    vi.mocked(backupRecover).mockResolvedValueOnce({ email: 'someone@example.test' } as never);
    show();
    await userEvent.click(button('I forgot my password'));
    expect(screen.getByText('For this you need the 24 words of your recovery key')).toBeInTheDocument();
    await userEvent.type(email(), 'someone@example.test');
    const words = Array.from({ length: 24 }, (_, n) => `word${n + 1}`);
    await userEvent.type(screen.getByLabelText('Recovery key'), words.slice(0, 23).join(' '));
    expect(screen.getByRole('alert')).toHaveTextContent('The recovery key has 24 words, and here are 23');
    await userEvent.type(screen.getByLabelText('New password'), 'an invented password');
    await userEvent.type(screen.getByLabelText('New password again'), 'an invented password');
    expect(button('Save the new password')).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Recovery key'), `  ${words[23]}`);
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(button('Save the new password'));
    expect(backupRecover).toHaveBeenCalledExactlyOnceWith(expect.anything(), { email: 'someone@example.test', mnemonic: words.join(' '), newPassphrase: 'an invented password' });
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledOnce());
  });

  it('gives a service of unknown make no name', () => {
    show({ providerKind: 'unknown' });
    expect(screen.getByRole('heading', { name: 'Sign in to your backup service' })).toBeInTheDocument();
    expect(screen.queryByText(/Endstate Cloud|self-hosted/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /account|purchase code/i })).toBeNull();
  });
});
