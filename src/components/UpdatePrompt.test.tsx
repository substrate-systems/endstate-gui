import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { UpdatePrompt, runUpdateCheck } from './UpdatePrompt';
import { RELEASES_URL } from '@/lib/update-support';
import { ownUpdateLine, setOwnUpdate, useOwnUpdate } from '@/lib/own-update';
import { whileComputerChanges } from '@/lib/computer-state';
import { OwnUpdateFoot } from './app/own-update-foot';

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

const WAITS = { text: 'The new version of Endstate is here. It waits until the work of Endstate is done', onPress: expect.any(Function) };
const HERE = { text: 'The new version of Endstate is here', press: 'Restart to update', onPress: expect.any(Function) };
const WORK = [
  ['a save', 'capture', []], ['a setup', 'apply', []], ['an undo of settings', 'revert', []], ['an undo of apps', 'rollback', []],
  ['an update of apps', 'install-updates', []], ['an undo of a save', 'saves', ['undo']],
  ['a transfer to the online backup', 'backup', ['push']], ['a transfer from the online backup', 'backup', ['pull']],
] as const;

/** Nothing restarts, however long the person leaves the line alone. */
async function staysHere(update: ReturnType<typeof anUpdate>, installs = 0) {
  await vi.waitFor(() => expect(line()).toEqual(HERE));
  await new Promise((resolve) => setTimeout(resolve, 1300)); // it once restarted a second after the work
  expect(line()).toEqual(HERE);
  expect(update.install).toHaveBeenCalledTimes(installs);
  expect(mocks.relaunch).not.toHaveBeenCalled();
}

/** Work of the app that ends when the test says so, and after the test at the latest. */
const open = new Set<() => Promise<void>>();
function aRun(command: string, args: readonly string[] = []) {
  let end!: () => void;
  let fail!: (why: Error) => void;
  const run = whileComputerChanges(command, [...args], () => new Promise<void>((resolve, reject) => { end = resolve; fail = reject; })).catch(() => {});
  const stop = async () => { end(); await run; };
  open.add(stop);
  return { end: stop, fail: async () => { fail(new Error('stopped')); await run; } };
}

afterEach(async () => {
  for (const stop of open) await stop();
  open.clear();
});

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

    await act(async () => options.action.onClick());
    expect(update.download).toHaveBeenCalledTimes(1);
    // The foot of the screen says the rest, and a toast would lie over the page.
    expect(mocks.toast.dismiss).toHaveBeenCalledWith(options.id);
    expect(mocks.toast).toHaveBeenCalledTimes(1);
    expect(line()!.text).toBe('Downloading the new version of Endstate: 0.0 MB');
  });

  it('is downloaded once, also when the person asks for a check while that goes on', async () => {
    const update = anUpdate({ download: vi.fn(() => new Promise<undefined>(() => {})) });
    await acceptUpdate(update);
    await runUpdateCheck({ manual: true });
    expect(mocks.check).toHaveBeenCalledTimes(1);
    expect(update.download).toHaveBeenCalledTimes(1);
    expect(line()!.text).toBe('Downloading the new version of Endstate: 0.0 MB');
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

  // A restart over the result would hide what did not install. The installer of Windows ends the app at once.
  it.each(WORK)('waits for the end of %s and then for a press, and never restarts by itself', async (_what, command, args) => {
    const work = aRun(command, args);
    const update = anUpdate();
    await acceptUpdate(update);
    await vi.waitFor(() => expect(line()).toEqual(WAITS));
    // A press on a line that is a moment old counts for nothing.
    const { onPress } = line()!;
    await act(async () => onPress());
    expect(line()).toEqual(WAITS);

    await work.end();
    await staysHere(update);
    await press('Restart to update');
    await vi.waitFor(() => expect(mocks.relaunch).toHaveBeenCalledTimes(1));
    expect(update.install).toHaveBeenCalledTimes(1);
    expect(update.download).toHaveBeenCalledTimes(1);
  });

  it('waits for two kinds of work, one after the other', async () => {
    const save = aRun('capture');
    const update = anUpdate();
    await acceptUpdate(update);
    const transfer = aRun('backup', ['push']);
    await save.end();
    expect(line()).toEqual(WAITS);
    await transfer.end();
    await vi.waitFor(() => expect(line()).toEqual(HERE));
    const undo = aRun('revert');
    expect(line()).toEqual(WAITS);
    await undo.end();
    await staysHere(update);
  });

  it.each(WORK)('waits for a press also after %s failed', async (_what, command, args) => {
    const work = aRun(command, args);
    const update = anUpdate();
    await acceptUpdate(update);
    await work.fail();
    await staysHere(update);
  });

  it.each(WORK)('does not restart when %s began between the press and the end of the download', async (_what, command, args) => {
    let arrives!: (value: undefined) => void;
    const update = anUpdate({ download: vi.fn(() => new Promise<undefined>((resolve) => { arrives = resolve; })) });
    await acceptUpdate(update);
    const work = aRun(command, args);
    await act(async () => arrives(undefined));
    await vi.waitFor(() => expect(line()).toEqual(WAITS));
    await work.end();
    await staysHere(update);
  });

  it('does not restart over the result of work that began and ended during the download', async () => {
    let arrives!: (value: undefined) => void;
    const update = anUpdate({ download: vi.fn(() => new Promise<undefined>((resolve) => { arrives = resolve; })) });
    await acceptUpdate(update);
    await aRun('apply').end();
    await act(async () => arrives(undefined));
    await staysHere(update);
  });

  // The install and the restart are the next step of the press, so only work of the same moment fits between them.
  it('does not install when work began between the end of the download and the install', async () => {
    let work!: ReturnType<typeof aRun>;
    const update = anUpdate({ download: vi.fn(() => Promise.resolve(undefined).finally(() => { work = aRun('apply'); })) });
    await acceptUpdate(update);
    await vi.waitFor(() => expect(line()).toEqual(WAITS));
    await work.end();
    await staysHere(update);
  });

  it('does not restart over work that began while the new version went in, and does not install it twice', async () => {
    let work!: ReturnType<typeof aRun>;
    const update = anUpdate({ install: vi.fn(async () => { work = aRun('capture'); }) });
    await acceptUpdate(update);
    await vi.waitFor(() => expect(line()).toEqual(WAITS));
    await work.end();
    await staysHere(update, 1);
    await press('Restart to update');
    await vi.waitFor(() => expect(mocks.relaunch).toHaveBeenCalledTimes(1));
    expect(update.install).toHaveBeenCalledTimes(1);
  });

  it('restarts also while Endstate only looks at the online backup', async () => {
    const look = aRun('backup', ['list']);
    await acceptUpdate(anUpdate());
    await vi.waitFor(() => expect(mocks.relaunch).toHaveBeenCalledTimes(1));
    await look.end();
  });

  it('says nothing new for a check by hand while the new version is here', async () => {
    const work = aRun('capture');
    await acceptUpdate(anUpdate());
    await work.end();
    await vi.waitFor(() => expect(line()).toEqual(HERE));
    await runUpdateCheck({ manual: true });
    expect(mocks.check).toHaveBeenCalledTimes(1);
    expect(line()).toEqual(HERE);
  });

  it('own-update-foot: is said below every other screen from the press on, with the failure and its button', async () => {
    let fail!: (why: Error) => void;
    const update = anUpdate({ download: vi.fn(() => new Promise<undefined>((_resolve, reject) => { fail = reject; })) });
    render(<OwnUpdateFoot />);
    mocks.check.mockResolvedValue(update);
    await act(() => runUpdateCheck());
    expect(screen.queryByRole('status')).toBeNull();
    await press('Restart to update');
    expect(screen.getByRole('status')).toHaveTextContent('Downloading the new version of Endstate: 0.0 MB');
    await act(async () => fail(new Error('no network')));
    expect(screen.getByRole('status')).toHaveTextContent('The new version of Endstate could not be downloaded');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(update.download).toHaveBeenCalledTimes(2);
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
