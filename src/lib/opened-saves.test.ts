import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ invoke: vi.fn(), unlock: vi.fn() }));
vi.mock('./tauri-bridge', async (original) => ({ ...(await original<object>()), invoke: host.invoke }));
vi.mock('./engine-exec', async (original) => ({ ...(await original<object>()), runEndstateOnce: host.unlock }));

import { loadSettings } from '../settings';
import type { LockedSaveFailed } from './locked-save';

/** The folders on the disk of this invented computer: whether each one has the mark of a setup. */
let folders: Map<string, boolean>;
let stuck: boolean;
let saves: typeof import('./opened-saves');
const settings = loadSettings();
const open = () => saves.openLockedSave(settings, '/stick/work (locked).endstate', 'seven quiet lamps');
const refuse = (error: object | null, more: object = {}) => host.unlock.mockResolvedValueOnce({ success: false, error: { kind: 'command_failed', message: 'x', command: '', exitCode: 1 }, ...(error && { envelope: { success: false, error } }), ...more });

beforeEach(async () => {
  folders = new Map();
  stuck = false;
  let count = 0;
  host.unlock.mockReset().mockResolvedValue({ success: true, envelope: { success: true, data: {} } });
  host.invoke.mockReset().mockImplementation(async (command: string, args: { folder: string; afterSetup?: boolean }) => {
    if (command === 'make_opened_save_folder') { const folder = `/data/opened-saves/opened-${++count}`; folders.set(folder, false); return folder; }
    if (command === 'keep_opened_save_folder') { folders.set(args.folder, true); return null; }
    if (command === 'remove_opened_save_folder') {
      if (stuck) throw new Error('in use');
      if (folders.get(args.folder) && !args.afterSetup) return false;
      folders.delete(args.folder);
      return true;
    }
    if (command === 'clean_opened_saves') return { kept: ['/data/opened-saves/opened-before'], failed: ['/data/opened-saves/opened-stuck'] };
    throw new Error(command);
  });
  vi.resetModules();
  saves = await import('./opened-saves');
});

describe('an opened save', () => {
  it('lies in a folder of its own, and goes when the person leaves it', async () => {
    const save = await open();
    expect(save).toEqual({ name: 'work.endstate', path: '/data/opened-saves/opened-1/work.endstate', availability: 'local' });
    expect(saves.openedFolderOf(save.path)).toBe('/data/opened-saves/opened-1');
    expect(saves.openedFolderOf('/data/opened-saves/opened-10/work.endstate')).toBeUndefined();
    expect(saves.readableCopies()).toEqual([]);
    await saves.leaveOpenedSave(save.path);
    expect([...folders]).toEqual([]);
    expect(saves.openedFolderOf(save.path)).toBeUndefined();
  });

  it('gets its mark before a setup begins, and then only the person removes it', async () => {
    const save = await open();
    await saves.whileOpenedSaveRuns(save.path, async () => {
      await saves.keepForSetup(save.path);
      expect([...folders.values()]).toEqual([true]);
      await expect(saves.removeReadableCopy('/data/opened-saves/opened-1')).rejects.toThrow('Wait until it ends');
    });
    await saves.leaveOpenedSave(save.path);
    expect(saves.readableCopies()).toEqual(['/data/opened-saves/opened-1']);
    await saves.removeReadableCopy('/data/opened-saves/opened-1');
    expect([folders.size, saves.readableCopies()]).toEqual([0, []]);
  });

  it('goes with the app only while no setup began', async () => {
    const { path } = await open();
    expect(saves.goesWhenLeft(path)).toBe(true);
    await saves.keepForSetup(path);
    expect(saves.goesWhenLeft(path)).toBe(false);
    expect(saves.goesWhenLeft('/setups/desk.endstate')).toBe(false);
  });

  it('says it when it cannot get its mark, so that no setup begins', async () => {
    const save = await open();
    host.invoke.mockRejectedValueOnce(new Error('read only'));
    await expect(saves.keepForSetup(save.path)).rejects.toThrow('read only');
    expect(saves.readableCopies()).toEqual([]);
  });

  it('stays while a look uses it, and goes at its end', async () => {
    const save = await open();
    await saves.whileOpenedSaveRuns(save.path, async () => {
      await saves.leaveOpenedSave(save.path);
      expect(folders.size).toBe(1);
    });
    expect(folders.size).toBe(0);
  });

  it('leaves an ordinary save as it is', async () => {
    expect(await saves.whileOpenedSaveRuns('/home/saves/a.endstate', async () => 'ran')).toBe('ran');
    await saves.keepForSetup('/home/saves/a.endstate');
    await saves.leaveOpenedSave('/home/saves/a.endstate');
    await saves.removeReadableCopy('/home/saves');
    expect(host.invoke).not.toHaveBeenCalled();
  });
});

describe('what the screens hear of the copies', () => {
  const FOLDER = '/data/opened-saves/opened-1';

  it('goes without a word when the person leaves before a setup, and not after one began', async () => {
    await open();
    expect(saves.leaveUnstarted()).toBe(true);
    await vi.waitFor(() => expect(folders.size).toBe(0));
    const used = await open();
    await saves.keepForSetup(used.path);
    expect(saves.leaveUnstarted()).toBe(false);
    expect(folders.size).toBe(1);
  });

  it('names a copy only after its run, and again with the failure when it stays', async () => {
    const save = await open();
    const { result } = renderHook(() => saves.useReadableCopies());
    await act(() => saves.whileOpenedSaveRuns(save.path, async () => { await saves.keepForSetup(save.path); expect(saves.readableCopies()).toEqual([FOLDER]); }));
    expect(result.current).toEqual([{ folder: FOLDER, isStuck: false }]);
    stuck = true;
    await act(() => expect(saves.removeReadableCopy(FOLDER)).rejects.toThrow('in use'));
    expect(result.current).toEqual([{ folder: FOLDER, isStuck: true }]);
    stuck = false;
    await act(() => saves.removeReadableCopy(FOLDER));
    expect(result.current).toEqual([]);
  });

  it('names a copy that Endstate could not remove by itself', async () => {
    const save = await open();
    stuck = true;
    const { result } = renderHook(() => saves.useReadableCopies());
    await act(() => saves.leaveOpenedSave(save.path));
    expect(result.current).toEqual([{ folder: FOLDER, isStuck: true }]);
  });

  it('knows the locked file of a copy, also after the person removed it', async () => {
    const save = await open();
    await saves.keepForSetup(save.path);
    expect([saves.lockedFileOf(save.path), saves.lockedFileOfRemoved(save.path)]).toEqual(['/stick/work (locked).endstate', undefined]);
    await saves.removeReadableCopy(FOLDER);
    expect([saves.lockedFileOfRemoved(save.path), saves.folderOfCopy(save.path)]).toEqual(['/stick/work (locked).endstate', FOLDER]);
  });
});

describe('an opening that did not work', () => {
  const failure = () => open().then(() => { throw new Error('opened'); }, (err: LockedSaveFailed) => err.failure);

  it('leaves no folder, and says why', async () => {
    refuse({ code: 'SAVE_PASSWORD_WRONG', message: 'Said.' });
    expect(await failure()).toMatchObject({ kind: 'wrong-password' });
    expect(folders.size).toBe(0);
  });

  it('removes the copy that the engine could not, and then tells only what ended the work', async () => {
    refuse({ code: 'SAVE_READABLE_COPY_LEFT', message: 'Said.', detail: { paths: ['/data/opened-saves/opened-1/x.tmp'], reason: { code: 'MANIFEST_WRITE_FAILED', message: 'Said.', detail: { error: 'no space left on device' } } } });
    expect(await failure()).toMatchObject({ kind: 'no-space' });
    expect(folders.size).toBe(0);
  });

  it('names the place when it cannot remove the copy either', async () => {
    stuck = true;
    refuse({ code: 'SAVE_READABLE_COPY_LEFT', message: 'Said.', detail: { paths: ['/data/opened-saves/opened-1/x.tmp'], reason: { code: 'SAVE_STOPPED', message: 'Said.' } } });
    expect(await failure()).toMatchObject({ kind: 'readable-copy-left', places: ['/data/opened-saves/opened-1/x.tmp'], because: { kind: 'stopped' } });
    refuse(null);
    expect(await failure()).toMatchObject({ kind: 'readable-copy-left', places: ['/data/opened-saves/opened-2'], because: { kind: 'no-answer' } });
    refuse({ code: 'SAVE_PASSWORD_WRONG', message: 'Said.' });
    expect(await failure()).toMatchObject({ kind: 'wrong-password' });
  });
});

it('finds at the start what a setup used before, and what could not be removed', async () => {
  expect(await saves.cleanOpenedSaves()).toEqual({ failed: ['/data/opened-saves/opened-stuck'] });
  await saves.cleanOpenedSaves();
  expect(saves.readableCopies()).toEqual(['/data/opened-saves/opened-before']);
});

it('keeps the choices for an opened save in its folder', async () => {
  const save = await open();
  const { savedDestinationChoices } = await import('./destination-choices');
  host.invoke.mockResolvedValue({ apps: {}, path: null });
  await savedDestinationChoices(save.path, {});
  await savedDestinationChoices('/home/saves/a.endstate', {});
  const sent = host.invoke.mock.calls.filter(([command]) => command === 'setup_destination_choices').map(([, args]) => args.openedFolder);
  expect(sent).toEqual(['/data/opened-saves/opened-1', undefined]);
});
