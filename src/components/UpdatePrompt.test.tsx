import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { UpdatePrompt, runUpdateCheck } from './UpdatePrompt';
import { RELEASES_URL } from '@/lib/update-support';
import { whileComputerChanges } from '@/lib/computer-state';
import { LeaveGuard } from './leave-guard';

const mocks = vi.hoisted(() => {
  const toast = Object.assign(vi.fn(), {
    loading: vi.fn(() => 'progress'),
    dismiss: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  });
  return {
    toast,
    check: vi.fn(),
    relaunch: vi.fn(),
    openExternal: vi.fn().mockResolvedValue(undefined),
    getBundleType: vi.fn(),
    isLinuxRuntime: vi.fn(),
    canReplaceAppImage: vi.fn(),
  };
});

vi.mock('sonner', () => ({ toast: mocks.toast }));
vi.mock('@tauri-apps/plugin-updater', () => ({ check: mocks.check }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: mocks.relaunch }));
vi.mock('../lib/tauri-bridge', () => ({
  isTauriRuntime: () => true,
  openExternal: mocks.openExternal,
  getBundleType: mocks.getBundleType,
  isLinuxRuntime: mocks.isLinuxRuntime,
  canReplaceAppImage: mocks.canReplaceAppImage,
}));

/** An update as plugin-updater hands it over: download and install are separate steps. */
function anUpdate({ download = vi.fn().mockResolvedValue(undefined), install = vi.fn().mockResolvedValue(undefined) } = {}) {
  return {
    version: '9.9.9',
    body: '',
    download,
    install,
    downloadAndInstall: vi.fn(async (onEvent) => { await download(onEvent); await install(); }),
  };
}

/** Finds the update prompt that runUpdateCheck shows, and presses its "Install and restart" action. */
async function acceptUpdate(update: ReturnType<typeof anUpdate>) {
  mocks.check.mockResolvedValue(update);
  await runUpdateCheck();
  const prompt = mocks.toast.mock.calls.find(([title]) => String(title).includes('is available'));
  expect(prompt, 'the update prompt was not shown').toBeDefined();
  prompt![1].action.onClick();
}

/** An AppImage in a folder of the person's own, unless a test says otherwise. */
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getBundleType.mockResolvedValue('appimage');
  mocks.isLinuxRuntime.mockReturnValue(true);
  mocks.canReplaceAppImage.mockResolvedValue(true);
});

describe('Checking for an update', () => {
  // An unstamped Linux binary would get the AppImage entry, and the updater would rewrite the running binary.
  it('never asks the updater at launch on a Linux build that cannot install an update', async () => {
    mocks.getBundleType.mockResolvedValue(null);
    mocks.check.mockResolvedValue(anUpdate());
    render(<UpdatePrompt />);
    await new Promise((resolve) => setTimeout(resolve, 50)); // the launch check starts on mount and has no completion to await
    expect(mocks.check).not.toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it('never asks the updater for a manual check on a Linux build that cannot install an update', async () => {
    mocks.getBundleType.mockResolvedValue(null);
    await runUpdateCheck({ manual: true });
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it.each([['deb', true], ['appimage', true], ['rpm', true], ['nsis', false], ['msi', false], [null, false], ['app', false]] as const)(
    'checks at launch for bundle type %s (Linux: %s)', async (bundle, onLinux) => {
      mocks.getBundleType.mockResolvedValue(bundle);
      mocks.isLinuxRuntime.mockReturnValue(onLinux);
      mocks.check.mockResolvedValue(null);
      render(<UpdatePrompt />);
      await vi.waitFor(() => expect(mocks.check).toHaveBeenCalledTimes(1));
    },
  );
});

describe('An update that Endstate does not install itself', () => {
  // A deb or an rpm belongs to the system, and an AppImage is replaced only in a folder of the person's own.
  it.each([
    ['an installed deb', 'deb', true],
    ['an installed rpm', 'rpm', true],
    ['an AppImage that cannot be replaced where it lies', 'appimage', false],
  ] as const)('offers the release page and never the in-place install for %s', async (_what, bundle, replaceable) => {
    mocks.getBundleType.mockResolvedValue(bundle);
    mocks.canReplaceAppImage.mockResolvedValue(replaceable);
    const update = anUpdate();
    mocks.check.mockResolvedValue(update);
    await runUpdateCheck();

    const prompt = mocks.toast.mock.calls.find(([title]) => String(title).includes('is available'));
    expect(prompt, 'the update prompt was not shown').toBeDefined();
    expect(prompt![1].description).toBe('A new version is ready to download.');
    expect(prompt![1].action.label).toBe('Download');

    prompt![1].action.onClick();
    expect(mocks.openExternal).toHaveBeenCalledExactlyOnceWith(RELEASES_URL);
    expect(update.download).not.toHaveBeenCalled();
    expect(update.install).not.toHaveBeenCalled();
  });
});

describe('Installing an update', () => {
  it('restarts the app after the update installs', async () => {
    await acceptUpdate(anUpdate());
    await vi.waitFor(() => expect(mocks.relaunch).toHaveBeenCalledTimes(1));
    expect(mocks.toast.error).not.toHaveBeenCalled();
  });

  // The installer of Windows ends the app at once, so the question comes before the install.
  it('asks before the install while a setup is at work, and offers it again when the person stays', async () => {
    let end!: () => void;
    const run = whileComputerChanges('apply', [], () => new Promise<void>((resolve) => { end = resolve; }));
    render(<LeaveGuard />);
    const update = anUpdate();
    await acceptUpdate(update);

    await userEvent.click(await screen.findByRole('button', { name: 'Keep it open' }));
    expect(update.install).not.toHaveBeenCalled();
    expect(mocks.relaunch).not.toHaveBeenCalled();
    const ready = () => mocks.toast.mock.calls.filter(([title]) => title === 'Endstate 9.9.9 is ready to install');
    await vi.waitFor(() => expect(ready()).toHaveLength(1));

    ready()[0][1].action.onClick();
    await userEvent.click(await screen.findByRole('button', { name: 'Restart anyway' }));
    await vi.waitFor(() => expect(mocks.relaunch).toHaveBeenCalledTimes(1));
    expect(update.download).toHaveBeenCalledTimes(1);
    expect(update.install).toHaveBeenCalledTimes(1);
    end();
    await run;
  });

  // An AppImage whose folder changed after the check, or a full disk.
  it('shows one plain line with the download link when the install fails, and does not try again', async () => {
    const update = anUpdate({ install: vi.fn().mockRejectedValue('Permission denied (os error 13)') });
    await acceptUpdate(update);

    await vi.waitFor(() => expect(mocks.toast.error).toHaveBeenCalledTimes(1));
    const [line, options] = mocks.toast.error.mock.calls[0];
    expect(line).toBe('Update could not be installed. Download the new version instead.');
    expect(options.description).toBeUndefined();
    expect(options.action.label).toBe('Download');

    options.action.onClick();
    expect(mocks.openExternal).toHaveBeenCalledExactlyOnceWith(RELEASES_URL);

    expect(update.download).toHaveBeenCalledTimes(1);
    expect(update.install).toHaveBeenCalledTimes(1);
    expect(mocks.check).toHaveBeenCalledTimes(1);
    expect(mocks.relaunch).not.toHaveBeenCalled();
  });

  it('keeps the generic failure when the download fails, and never starts the install', async () => {
    const update = anUpdate({ download: vi.fn().mockRejectedValue(new Error('signature verification failed')) });
    await acceptUpdate(update);

    await vi.waitFor(() => expect(mocks.toast.error).toHaveBeenCalledWith('Update failed', { description: 'signature verification failed' }));
    expect(update.install).not.toHaveBeenCalled();
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });
});
