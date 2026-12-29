import { expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen } from '@/test/test-utils';
import { HostedBackupSessionCheck } from './hosted-backup-session-check';

const page = (props: Partial<Parameters<typeof HostedBackupSessionCheck>[0]> = {}) =>
  renderWithProviders(<HostedBackupSessionCheck failed={false} busy={false} onRetry={vi.fn()} {...props} />);

it('sign-in: says that it could not find out, and tries again', async () => {
  const onRetry = vi.fn();
  page({ failed: true, onRetry });
  expect(screen.getByRole('heading', { name: 'Sign in to Endstate Cloud' })).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('Endstate could not find out whether you are signed in');
  await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
  expect(onRetry).toHaveBeenCalledOnce();
});

it.each([['before the first answer', {}], ['while it tries again', { failed: true, busy: true }]])('sign-in: claims nothing %s', (_, props) => {
  page(props);
  expect(screen.getByText('Finding out whether you are signed in')).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
});

it('sign-in: names no account and no purchase for a service of the person', () => {
  page({ providerKind: 'self-hosted', failed: true });
  expect(screen.getByRole('heading', { name: 'Sign in to your self-hosted backup' })).toBeVisible();
  expect(document.body).not.toHaveTextContent(/endstate cloud|an account|purchase code/i);
});
