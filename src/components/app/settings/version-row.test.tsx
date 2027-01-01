import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { VersionRow } from './version-row';
import { runUpdateCheck } from '@/components/UpdatePrompt';
import { setOwnCheck } from '@/lib/own-update';
import { getBundleType, isLinuxRuntime, type BundleType } from '@/lib/tauri-bridge';

vi.mock('@/components/UpdatePrompt', () => ({ runUpdateCheck: vi.fn() }));
vi.mock('@/lib/tauri-bridge', () => ({ isTauriRuntime: () => true, getBundleType: vi.fn(), isLinuxRuntime: vi.fn(), canReplaceAppImage: async () => true }));

const NOT_AVAILABLE = 'Updates are not available for this build.';
const checkButton = () => screen.getByRole('button', { name: 'Check for updates' });

/** The runtime's answers: what the bundler stamped into the binary, and whether the webview runs on Linux. */
function runtime(bundleType: BundleType | null, onLinux: boolean) {
  vi.mocked(getBundleType).mockResolvedValue(bundleType);
  vi.mocked(isLinuxRuntime).mockReturnValue(onLinux);
}

describe('the version in the settings', () => {
  beforeEach(() => {
    vi.mocked(getBundleType).mockReset();
    vi.mocked(isLinuxRuntime).mockReset();
    vi.mocked(runUpdateCheck).mockReset();
    act(() => setOwnCheck(null));
    vi.stubGlobal('__APP_VERSION__', '1.0.0');
  });

  // An AppImage updates in place; a deb or an rpm still checks, and then offers the release page.
  it.each(['deb', 'rpm', 'appimage'] as const)('offers the check on Linux for an installed %s', async (bundle) => {
    runtime(bundle, true);
    render(<VersionRow />);
    await waitFor(() => expect(checkButton()).not.toHaveAttribute('aria-disabled'));
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });

  // A binary that no bundler stamped has no bundle type, and the updater would rewrite it as an AppImage.
  it('offers no check on Linux when the runtime reports no bundle type', async () => {
    runtime(null, true);
    render(<VersionRow />);
    expect(await screen.findByText(NOT_AVAILABLE)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
  });

  it('holds the check until the runtime has reported the bundle type', async () => {
    vi.mocked(getBundleType).mockReturnValue(new Promise(() => {}));
    vi.mocked(isLinuxRuntime).mockReturnValue(true);
    render(<VersionRow />);
    expect(checkButton()).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(checkButton());
    expect(runUpdateCheck).not.toHaveBeenCalled();
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });

  // The Windows updater picks the installer from the downloaded file, and macOS replaces the app bundle.
  it.each([['msi', false], ['nsis', false], [null, false], ['app', false]] as const)(
    'keeps the check for bundle type %s off Linux', async (bundle, onLinux) => {
      runtime(bundle, onLinux);
      render(<VersionRow />);
      await waitFor(() => expect(checkButton()).not.toHaveAttribute('aria-disabled'));
      expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
    },
  );

  it('says that it is the newest one only after a check that said so', async () => {
    runtime('nsis', false);
    render(<VersionRow />);
    expect(screen.getByText('Not checked yet')).toBeVisible();
    await waitFor(() => expect(checkButton()).not.toHaveAttribute('aria-disabled'));
    await userEvent.click(checkButton());
    expect(runUpdateCheck).toHaveBeenCalledExactlyOnceWith({ manual: true });

    act(() => setOwnCheck('failed'));
    expect(screen.getByText('Endstate could not find out whether it is the newest one')).toBeVisible();
    act(() => setOwnCheck('newest'));
    expect(screen.getByText('The newest one')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
  });
});
