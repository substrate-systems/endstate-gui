import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { LicencesLink } from './licences-link';
import { isTauriRuntime, licencesFolder, openFolder } from '@/lib/tauri-bridge';

vi.mock('@/lib/tauri-bridge', () => ({ isTauriRuntime: vi.fn(), licencesFolder: vi.fn(), openFolder: vi.fn() }));

const FOLDER = 'C:\\Apps\\Endstate\\licences';
const link = () => screen.getByRole('button', { name: 'Open-source licences' });

beforeEach(() => {
  vi.mocked(isTauriRuntime).mockReturnValue(true);
  vi.mocked(licencesFolder).mockReset().mockResolvedValue(FOLDER);
  vi.mocked(openFolder).mockReset().mockResolvedValue({ ok: true });
});

it('opens the folder with the licences of the installed app', async () => {
  render(<LicencesLink />);
  await userEvent.click(link());
  expect(openFolder).toHaveBeenCalledExactlyOnceWith(FOLDER);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('names the folder when it does not open, until it does', async () => {
  vi.mocked(openFolder).mockRejectedValueOnce(new Error('no file manager'));
  render(<LicencesLink />);
  await userEvent.click(link());
  expect(await screen.findByRole('alert')).toHaveTextContent(`Could not open ${FOLDER}`);
  await userEvent.click(link());
  expect(screen.queryByRole('alert')).toBeNull();
});

it('is not there in a browser, which has no such folder', () => {
  vi.mocked(isTauriRuntime).mockReturnValue(false);
  render(<LicencesLink />);
  expect(screen.queryByRole('button')).toBeNull();
});
