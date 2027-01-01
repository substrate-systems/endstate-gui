import { expect, it, vi } from 'vitest';
import { fireEvent, renderWithProviders, screen, waitFor } from '@/test/test-utils';
import type { AppSettings } from '@/settings';
import { RecoverForm } from './recover-form';
import { keyText } from './key-file';

const recover = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock('@/lib/backup-bridge', () => ({ backupRecover: recover, BackupCommandError: class extends Error {} }));

const WORDS = Array.from({ length: 24 }, (_, at) => `word${at + 1}`);

it.each([
  ['the 24 words', WORDS.join('\n ')],
  ['the whole file that the person saved', keyText(WORDS, { email: 'user@example.com', madeOn: '2026-03-09' })],
])('takes %s as the recovery key', async (_, pasted) => {
  recover.mockClear();
  renderWithProviders(<RecoverForm settings={{} as AppSettings} onRecovered={vi.fn()} onSwitchTab={vi.fn()} />);
  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill('Email', 'user@example.com');
  fill('Recovery key', pasted);
  fill('New password', 'a long new password');
  fill('New password again', 'a long new password');
  expect(screen.getByText('24 of 24 words')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Save the new password' }));
  await waitFor(() => expect(recover).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ mnemonic: WORDS.join(' ') })));
});
