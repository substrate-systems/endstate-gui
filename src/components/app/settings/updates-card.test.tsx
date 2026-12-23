import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { UpdatesCard } from './updates-card';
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

describe('Updates card', () => {
  beforeEach(() => {
    vi.mocked(getBundleType).mockReset();
    vi.mocked(isLinuxRuntime).mockReset();
  });

  // An AppImage updates in place; a deb or an rpm still checks, and then offers the release page.
  it.each(['deb', 'rpm', 'appimage'] as const)('offers the check on Linux for an installed %s', async (bundle) => {
    runtime(bundle, true);
    render(<UpdatesCard />);
    await waitFor(() => expect(checkButton()).toBeEnabled());
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });

  // A binary that no bundler stamped has no bundle type, and the updater would rewrite it as an AppImage.
  it('offers no check on Linux when the runtime reports no bundle type', async () => {
    runtime(null, true);
    render(<UpdatesCard />);
    expect(await screen.findByText(NOT_AVAILABLE)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
  });

  it('holds the check until the runtime has reported the bundle type', () => {
    vi.mocked(getBundleType).mockReturnValue(new Promise(() => {}));
    vi.mocked(isLinuxRuntime).mockReturnValue(true);
    render(<UpdatesCard />);
    expect(checkButton()).toBeDisabled();
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });

  // The Windows updater picks the installer from the downloaded file, and macOS replaces the app bundle.
  it.each([['msi', false], ['nsis', false], [null, false], ['app', false]] as const)(
    'keeps the check for bundle type %s off Linux', async (bundle, onLinux) => {
      runtime(bundle, onLinux);
      render(<UpdatesCard />);
      await waitFor(() => expect(checkButton()).toBeEnabled());
      expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
    },
  );
});
