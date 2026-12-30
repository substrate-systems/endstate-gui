import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { UpdatePrompt, runUpdateCheck } from './UpdatePrompt';
import { RELEASES_URL } from '@/lib/update-support';
import { ownUpdateLine, setOwnUpdate, useOwnUpdate } from '@/lib/own-update';
import { whileComputerChanges } from '@/lib/computer-state';
import { LeaveGuard } from './leave-guard';

const mocks = vi.hoisted(() => {
  const toast = Object.assign(vi.fn(), {
    loading: vi.fn(),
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

/** The line about the new version on the start screen, as it is now. Null when it has none. */
function line() {
  const now = renderHook(() => useOwnUpdate()).result.current;
  return now && { ...ownUpdateLine(now.update), onPress: now.onPress };
}

const press = async (label: string) => {
  const now = line();
  expect(now?.press).toBe(label);
  await act(async () => now!.onPress());
};

/** Finds a new version, and presses its button. */
async function acceptUpdate(update: ReturnType<typeof anUpdate>) {
  mocks.check.mockResolvedValue(update);
  await runUpdateCheck();
  await press('Restart to update');
}

/** An AppImage in a folder of the person's own, unless a test says otherwise. */
beforeEach(() => {
  vi.clearAllMocks();
  setOwnUpdate(null);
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
    expect(line()).toBeNull();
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

describe('A new version', () => {
  it('home-update: is a line on the start screen after the check at launch, and no toast', async () => {
    mocks.check.mockResolvedValue(anUpdate());
    render(<UpdatePrompt />);
    await vi.waitFor(() => expect(line()).toMatchObject({ text: 'A new version of Endstate is ready', title: 'Version 9.9.9', press: 'Restart to update' }));
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it('also answers in a toast, with the same words, a person who asked for the check in the settings', async () => {
    const update = anUpdate({ download: vi.fn(() => new Promise<undefined>(() => {})) });
    mocks.check.mockResolvedValue(update);
    await runUpdateCheck({ manual: true });
    const [words, options] = mocks.toast.mock.calls[0];
    expect(words).toBe(line()!.text);
    expect([options.action.label, options.cancel.label]).toEqual(['Restart to update', 'Later']);

    options.action.onClick({ preventDefault: vi.fn() });
    expect(update.download).toHaveBeenCalledTimes(1);
    expect(mocks.toast.mock.lastCall![0]).toBe('Downloading the new version of Endstate: 0.0 MB');
    expect(mocks.toast.mock.lastCall![0]).toBe(line()!.text);
    expect(mocks.toast.mock.lastCall![1]).toMatchObject({ id: options.id, action: undefined, cancel: undefined });
  });

  it('is downloaded once, also when the person asks for a check while that goes on', async () => {
    const update = anUpdate({ download: vi.fn(() => new Promise<undefined>(() => {})) });
    await acceptUpdate(update);
    await runUpdateCheck({ manual: true });
    expect(mocks.check).toHaveBeenCalledTimes(1);
    expect(update.download).toHaveBeenCalledTimes(1);
    expect(mocks.toast.mock.lastCall![0]).toBe('Downloading the new version of Endstate: 0.0 MB');
  });

  it('stays on the start screen after "Later", and says no more in a toast', async () => {
    mocks.check.mockResolvedValue(anUpdate({ download: vi.fn(() => new Promise<undefined>(() => {})) }));
    await runUpdateCheck({ manual: true });
    mocks.toast.mock.calls[0][1].cancel.onClick();
    await press('Restart to update');
    expect(line()!.text).toMatch(/^Downloading/);
    expect(mocks.toast).toHaveBeenCalledTimes(1);
  });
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

    expect(line()!.text).toBe('A new version of Endstate is ready');
    await press('Download');
    expect(mocks.openExternal).toHaveBeenCalledExactlyOnceWith(RELEASES_URL);
    expect(update.download).not.toHaveBeenCalled();
    expect(update.install).not.toHaveBeenCalled();
  });
});

describe('Installing an update', () => {
  it('restarts the app after the update installs', async () => {
    await acceptUpdate(anUpdate());
    await vi.waitFor(() => expect(mocks.relaunch).toHaveBeenCalledTimes(1));
    expect(line()!.warns).toBeFalsy();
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
    await vi.waitFor(() => expect(line()!.text).toBe('A new version of Endstate is ready'));

    await press('Restart to update');
    await userEvent.click(await screen.findByRole('button', { name: 'Restart anyway' }));
    await vi.waitFor(() => expect(mocks.relaunch).toHaveBeenCalledTimes(1));
    expect(update.download).toHaveBeenCalledTimes(1);
    expect(update.install).toHaveBeenCalledTimes(1);
    end();
    await run;
  });

  // An AppImage whose folder changed after the check, or a full disk.
  it('says so and offers the download when the install fails, and does not try again', async () => {
    const update = anUpdate({ install: vi.fn().mockRejectedValue('Permission denied (os error 13)') });
    await acceptUpdate(update);

    await vi.waitFor(() => expect(line()).toMatchObject({ text: 'The new version of Endstate could not be installed. Download it instead', warns: true }));
    await press('Download');
    expect(mocks.openExternal).toHaveBeenCalledExactlyOnceWith(RELEASES_URL);

    expect(update.download).toHaveBeenCalledTimes(1);
    expect(update.install).toHaveBeenCalledTimes(1);
    expect(mocks.check).toHaveBeenCalledTimes(1);
    expect(mocks.relaunch).not.toHaveBeenCalled();
  });

  it('says so when the download fails, never starts the install, and tries again after a press', async () => {
    const update = anUpdate({ download: vi.fn().mockRejectedValueOnce(new Error('signature verification failed')).mockResolvedValue(undefined) });
    await acceptUpdate(update);

    await vi.waitFor(() => expect(line()).toMatchObject({ text: 'The new version of Endstate could not be downloaded', warns: true }));
    expect(update.install).not.toHaveBeenCalled();
    expect(mocks.openExternal).not.toHaveBeenCalled();

    await press('Try again');
    await vi.waitFor(() => expect(mocks.relaunch).toHaveBeenCalledTimes(1));
    expect(update.download).toHaveBeenCalledTimes(2);
  });

  it('says that the new version is there when Endstate cannot start itself again', async () => {
    mocks.relaunch.mockRejectedValueOnce(new Error('not allowed'));
    await acceptUpdate(anUpdate());
    await vi.waitFor(() => expect(line()!.text).toBe('The new version of Endstate is installed. Close Endstate and open it again'));
  });
});
