import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { UpdatesCard } from './updates-card';
import { HostOsContext, type HostOs } from '@/lib/host-os';
import { getBundleType } from '@/lib/tauri-bridge';

vi.mock('@/components/UpdatePrompt', () => ({ runUpdateCheck: vi.fn() }));
vi.mock('@/lib/tauri-bridge', () => ({ isTauriRuntime: () => true, getBundleType: vi.fn() }));

const renderOn = (os: HostOs | null) => render(<HostOsContext.Provider value={os}><UpdatesCard /></HostOsContext.Provider>);
const NOT_AVAILABLE = 'Updates for Linux are not published yet.';

describe('Updates card', () => {
  beforeEach(() => { vi.mocked(getBundleType).mockReset(); });

  // The updater replaces a deb or rpm through the package manager and an AppImage in place.
  it.each(['deb', 'rpm', 'appimage'] as const)('offers the check on Linux for an installed %s', async (bundle) => {
    vi.mocked(getBundleType).mockResolvedValue(bundle);
    renderOn('linux');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check for updates' })).toBeEnabled());
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });

  // A binary that no bundler stamped has no bundle type, and the updater would fail on it.
  it('offers no check on Linux when the runtime reports no bundle type', async () => {
    vi.mocked(getBundleType).mockResolvedValue(null);
    renderOn('linux');
    expect(await screen.findByText(NOT_AVAILABLE)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
  });

  it('holds the check until the runtime has reported the bundle type', () => {
    vi.mocked(getBundleType).mockReturnValue(new Promise(() => {}));
    renderOn('linux');
    expect(screen.getByRole('button', { name: 'Check for updates' })).toBeDisabled();
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });

  it.each(['windows', 'darwin', null] as const)('keeps the check on %s without asking for a bundle type', (os) => {
    renderOn(os);
    expect(screen.getByRole('button', { name: 'Check for updates' })).toBeEnabled();
    expect(getBundleType).not.toHaveBeenCalled();
  });
});
