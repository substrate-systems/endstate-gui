import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen } from '@/test/test-utils';
import userEvent from '@testing-library/user-event';
import { AuthPane } from './auth-pane';
import type { AppSettings } from '@/settings';

const SETTINGS = {} as AppSettings;

describe('AuthPane claim setup', () => {
  it('keeps self-hosted sign-in free of managed account-creation and purchase-code routes', () => {
    renderWithProviders(
      <AuthPane
        settings={SETTINGS}
        providerKind="self-hosted"
        initialTab="sign-up"
        initialClaimMode
        onAuthenticated={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Sign in to your self-hosted backup' })).toBeInTheDocument();
    expect(screen.getByText('Your saves are there on any computer where you sign in')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Make an account' })).not.toBeInTheDocument();
    expect(screen.queryByText(/purchase code/i)).not.toBeInTheDocument();
  });

  it('sign-in: uses the claim heading and supports an explicit empty manual token', () => {
    renderWithProviders(
      <AuthPane
        settings={SETTINGS}
        initialClaimMode
        initialClaimToken=""
        onAuthenticated={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Finish your account' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /purchase code/i })).toHaveValue('');
  });

  it('switches from claim setup to regular sign-up explicitly', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AuthPane
        settings={SETTINGS}
        initialClaimMode
        initialClaimToken={'A'.repeat(43)}
        onAuthenticated={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /i have no purchase code/i }));

    expect(screen.getByRole('heading', { name: 'Make an account' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /email/i })).toBeInTheDocument();
  });

  it('stays in regular mode after leaving a deep-link claim for sign in and returning', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AuthPane
        settings={SETTINGS}
        initialClaimMode
        initialClaimToken={'A'.repeat(43)}
        onAuthenticated={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /i have no purchase code/i }));
    await user.click(screen.getByRole('button', { name: /i have an account/i }));
    await user.click(screen.getByRole('button', { name: 'Make an account' }));

    expect(screen.getByRole('heading', { name: 'Make an account' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /email/i })).toBeInTheDocument();
    expect(screen.queryByText(/purchase link is ready/i)).not.toBeInTheDocument();
  });

  it('does not resurrect manually-entered claim mode after navigating away', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AuthPane
        settings={SETTINGS}
        initialTab="sign-up"
        onAuthenticated={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'I have a purchase code' }));
    expect(screen.getByRole('heading', { name: 'Finish your account' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /i have an account/i }));
    await user.click(screen.getByRole('button', { name: 'Make an account' }));

    expect(screen.getByRole('heading', { name: 'Make an account' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /email/i })).toBeInTheDocument();
  });

  it('resets form state when a new keyed claim setup is mounted', async () => {
    const user = userEvent.setup();
    const onAuthenticated = vi.fn();
    const { rerender } = renderWithProviders(
      <AuthPane
        key="claim-1"
        settings={SETTINGS}
        initialClaimMode
        initialClaimToken={'A'.repeat(43)}
        onAuthenticated={onAuthenticated}
      />,
    );
    await user.type(screen.getByLabelText('Password'), 'partially-entered-password');

    rerender(
      <AuthPane
        key="claim-2"
        settings={SETTINGS}
        initialClaimMode
        initialClaimToken={'B'.repeat(43)}
        onAuthenticated={onAuthenticated}
      />,
    );

    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByText(/purchase link is ready/i)).toBeInTheDocument();
  });
});
