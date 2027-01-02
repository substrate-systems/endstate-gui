/** A save with a password, from the page to the engine: what is written where, and what is never written. */
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { ComponentProps } from 'react';
import type { SaveFlow as RealSaveFlow, SetupFlow as RealSetupFlow } from './components/app/intent';
import { capabilitiesOf } from './test/fake-setup-engine';
import { engine, installSetup, removeSetup } from './test/setup-app';
import { renderWithProviders, waitFor } from './test/test-utils';

const pages = vi.hoisted(() => ({ save: null as unknown, setup: null as unknown, drop: null as null | ((event: unknown) => void) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async (listener: (event: unknown) => void) => { pages.drop = listener; return vi.fn(); }) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());
// The screens have tests of their own. Here the tests call what such a screen calls.
vi.mock('./components/app/intent', async (load) => ({
  ...(await load<object>()),
  SaveFlow: (props: unknown) => { pages.save = props; return null; },
  SetupFlow: (props: unknown) => { pages.setup = props; return null; },
}));

import App from './App';
import { runEndstateOnce } from './lib/engine-exec';
import { NAME_IN_USE } from './lib/save-failure';
import { holdCaptures, makeCapture } from './lib/captures';
import { openLockedSave } from './lib/opened-saves';
import { loadSettings, saveSettings } from './settings';

const PASSWORD = 'seven quiet lamps, invented';
const CAPTURE = '/test/capture-cache/capture-1.endstate';
const PLACE = '/test/profiles/my-computer (locked).endstate';
const ORDINARY = '/test/profiles/my-computer.endstate';
let OPENED = '';
let opened = 0;
/** The folder of captures, when a test needs the one of a real computer. */
let cache: string | null = null;
const captured = { outputPath: CAPTURE, outputFormat: 'zip', draftText: '{}', apps: [] } as never;
const savePage = () => pages.save as ComponentProps<typeof RealSaveFlow>;
const setupPage = () => pages.setup as ComponentProps<typeof RealSetupFlow>;
const asked = () => vi.mocked(runEndstateOnce).mock.calls.map(([, command, args]) => [command, ...(args ?? [])]);
const host = () => (window as unknown as { __TAURI__: { core: { invoke: Mock<(command: string, args?: { paths?: string[] }) => Promise<unknown>> } } }).__TAURI__.core.invoke;
const sentTo = (command: string) => host().mock.calls.filter(([name]) => name === command).map(([, args]) => args as Record<string, unknown>);

const withLock = (os?: string) => {
  const capabilities = capabilitiesOf({ os });
  Object.assign(capabilities.commands as object, { lock: { supported: true }, unlock: { supported: true }, saves: { supported: true, flags: ['--from'] } });
  return capabilities;
};

async function openApp(rest: Parameters<typeof installSetup>[1] = {}, locked: string[] = [], kept?: Partial<ReturnType<typeof loadSettings>>, setup: Parameters<typeof installSetup>[0] = { apps: [] }) {
  installSetup(setup, { capabilities: withLock(), ...rest });
  // The desktop app keeps its settings under a name of their own, so they are written once it is the desktop app.
  if (kept) saveSettings({ ...loadSettings(), ...kept });
  const before = host().getMockImplementation()!;
  host().mockImplementation(async (command, args) => (
    command === 'get_capture_cache_directory' && cache ? cache : command === 'make_opened_save_folder' ? OPENED : command === 'remove_opened_save_folder' ? true :
    command === 'locked_saves' ? args!.paths!.filter((path) => locked.includes(path)) : before(command, args)));
  renderWithProviders(<App />);
  await waitFor(() => expect(asked().some(([command]) => command === 'capabilities')).toBe(true));
  await waitFor(() => expect(pages.save).not.toBeNull());
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 50); }); });
}

beforeEach(() => {
  cache = null;
  OPENED = `/local/opened-saves/opened-${++opened}`;
  Object.assign(pages, { save: null, setup: null, drop: null }); vi.mocked(runEndstateOnce).mockClear(); });
afterEach(() => { vi.restoreAllMocks(); removeSetup(); localStorage.clear(); });

const save = (fileName: string, password?: string) => act(async () => savePage().onSaveToFile(captured, { fileName, place: 'folder', password } as never));

describe('App: a save with a password', () => {
  it('is written straight to its place by the engine, and the kept save is the ordinary one', async () => {
    const kept: string[][] = [];
    await openApp({ fail: (command, args) => { if (command === 'saves') kept.push(args); return null; } });
    expect(await save('my-computer (locked).endstate', PASSWORD)).toMatchObject({ saved: true, path: PLACE, locked: true });
    expect(asked()).toContainEqual(['lock', '--from', CAPTURE, '--out', PLACE]);
    expect(vi.mocked(runEndstateOnce).mock.calls.find(([, command]) => command === 'lock')![3]).toBe(`${PASSWORD}\n`);
    expect(sentTo('copy_file')).toEqual([]);
    expect(kept).toEqual([['keep', '--from', CAPTURE, '--locked', PLACE]]);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/quiet lamps|\(locked\)/);
    expect(JSON.stringify(host().mock.calls)).not.toContain('quiet lamps');
  });

  it.each([
    ['the disk is full', { code: 'MANIFEST_WRITE_FAILED', message: 'The file could not be written.' }],
    ['the name is taken', { code: 'SAVE_OUTPUT_EXISTS', message: 'There is a file with this name.' }],
  ])('writes nothing else there when %s', async (_, error) => {
    await openApp({ fail: (command) => (command === 'lock' ? error : null) });
    await expect(save('my-computer (locked).endstate', PASSWORD)).rejects.toThrow();
    expect(sentTo('copy_file')).toEqual([]);
    expect(JSON.stringify({ ...localStorage })).not.toContain('scheduleManifestPath":"');
  });

  it('is refused, and not written without one, by an engine that cannot lock', async () => {
    await openApp({ capabilities: capabilitiesOf() });
    await expect(save('my-computer (locked).endstate', PASSWORD)).rejects.toMatchObject({ failure: { kind: 'needs-update' } });
    expect(sentTo('copy_file')).toEqual([]);
  });

  const saveLocked = (more: object) => act(async () => savePage().onSaveToFile(captured, { fileName: 'my-computer (locked).endstate', place: 'folder', password: PASSWORD, ...more } as never));
  const placeOf = (command: string[]) => command[command.indexOf('--out') + 1];

  it('replaces a file by a new one beside it that is locked already', async () => {
    await openApp();
    expect(await saveLocked({ replaces: true })).toMatchObject({ saved: true, path: PLACE, locked: true });
    const beside = placeOf(asked().find(([command]) => command === 'lock')!);
    expect(beside).not.toBe(PLACE);
    expect(sentTo('replace_with_locked')).toEqual([{ newPath: beside, oldPath: PLACE }]);
  });

  it('leaves the file that is there when the new one is not locked', async () => {
    await openApp({ fail: (command) => (command === 'lock' ? { code: 'MANIFEST_WRITE_FAILED', message: 'x' } : null) });
    await expect(saveLocked({ replaces: true })).rejects.toThrow();
    expect(sentTo('replace_with_locked')).toEqual([]);
    expect(sentTo('delete_file_silent')).toEqual([]);
  });

  it('replaces nothing when the person did not say so', async () => {
    await openApp();
    await saveLocked({});
    expect(asked()).toContainEqual(['lock', '--from', CAPTURE, '--out', PLACE]);
    expect(sentTo('replace_with_locked')).toEqual([]);
  });

  it('says where the lock begins before the engine starts', async () => {
    await openApp();
    const order: string[] = [];
    const onLocking = vi.fn(async (path: string) => { order.push(path); expect(asked().some(([command]) => command === 'lock')).toBe(false); });
    await saveLocked({ onLocking });
    expect(order).toEqual([PLACE]);
  });

  // `installSetup` makes the folder of the saves a link to `/disk/setups`.
  it.each<[way: string, os: string, ask: object, picked?: string]>([
    ['a typed name', 'linux', { fileName: 'my-computer.endstate' }],
    ['"Replace"', 'linux', { fileName: 'my-computer.endstate', replaces: true }],
    ['a picked file', 'linux', { place: 'elsewhere' }, ORDINARY],
    ['a picked file without its ending', 'linux', { place: 'elsewhere' }, '/test/profiles/my-computer'],
    ['the folder behind the link', 'linux', { place: 'elsewhere' }, '/disk/setups/my-computer.endstate'],
    ['other letters on Windows', 'windows', { fileName: 'My-Computer.endstate', replaces: true }],
    ['other letters on a Mac', 'darwin', { fileName: 'My-Computer.endstate', replaces: true }],
    ['a picked folder in other letters on a Mac', 'darwin', { place: 'elsewhere' }, '/Disk/Setups/my-computer.endstate'],
  ])('never takes the place of the file that the scheduled checks use, by %s', async (_, os, ask, picked) => {
    await openApp({ capabilities: withLock(os) }, [], { scheduleEnabled: true, scheduleManifestPath: ORDINARY });
    vi.mocked(saveDialog).mockResolvedValue(picked ?? null);
    await expect(saveLocked(ask)).rejects.toThrow(NAME_IN_USE);
    expect(asked().some(([command]) => command === 'lock')).toBe(false);
    expect(sentTo('replace_with_locked')).toEqual([]);
  });

  it('takes the place of the last save while the checks are off, and nothing compares with that file any more', async () => {
    await openApp({}, [], { scheduleManifestPath: ORDINARY });
    const partial = { ...captured as object, partial: true } as never;
    expect(await act(async () => savePage().onSaveToFile(partial, { fileName: 'my-computer.endstate', place: 'folder', replaces: true }))).toMatchObject({ saved: true, path: ORDINARY });
    expect(sentTo('copy_file')).toEqual([{ sourcePath: CAPTURE, destPath: ORDINARY }]);
    expect(loadSettings().scheduleManifestPath).toBeNull();
  });

  it('keeps the last save when a file with something left out goes beside it', async () => {
    await openApp({}, [], { scheduleManifestPath: ORDINARY });
    await act(async () => savePage().onSaveToFile({ ...captured as object, partial: true } as never, { fileName: 'other.endstate', place: 'folder' }));
    expect(loadSettings().scheduleManifestPath).toBe(ORDINARY);
  });

  it('says which files with a login are still there beside the new one', async () => {
    await openApp();
    const behindLink = '/disk/setups/my-computer.endstate';
    const other = '/test/profiles/other.endstate';
    const outcome = await act(async () => savePage().onSaveToFile(captured, { fileName: 'my-computer.endstate', place: 'folder', withLogin: [behindLink, other] }));
    expect(outcome.withLogin).toEqual([other]);
  });

  it.each([[true, 'and turns the checks off that use it'], [false, 'and no checks are on that it could turn off']])('deletes a save, %s: %s', async (scheduleEnabled) => {
    await openApp({}, [], { scheduleEnabled, scheduleManifestPath: ORDINARY });
    expect(await savePage().isOfChecks!(ORDINARY)).toBe(scheduleEnabled);
    expect(await act(async () => savePage().onDeleteSave!(ORDINARY))).toBe(true);
    expect(sentTo('delete_profile')).toEqual([{ path: ORDINARY, profilesDir: '/test/profiles' }]);
    expect(asked().filter(([command, verb]) => command === 'schedule' && verb === 'disable')).toHaveLength(scheduleEnabled ? 1 : 0);
    expect(loadSettings()).toMatchObject({ scheduleEnabled: false, scheduleManifestPath: null });
  });

  it('leaves the checks on when the file with a login is another one, or cannot be deleted', async () => {
    await openApp({}, [], { scheduleEnabled: true, scheduleManifestPath: ORDINARY });
    await act(async () => savePage().onDeleteSave!('/test/profiles/other.endstate'));
    const before = host().getMockImplementation()!;
    host().mockImplementation(async (command, args) => { if (command === 'delete_profile') throw new Error('The system refused the change.'); return before(command, args); });
    expect(await act(async () => savePage().onDeleteSave!(ORDINARY))).toBe(false);
    expect(asked().some(([command, verb]) => command === 'schedule' && verb === 'disable')).toBe(false);
    expect(loadSettings()).toMatchObject({ scheduleEnabled: true, scheduleManifestPath: ORDINARY });
  });

  it('takes a name in other letters on Linux, where it is another file', async () => {
    await openApp({ capabilities: withLock('linux') }, [], { scheduleEnabled: true, scheduleManifestPath: ORDINARY });
    expect(await saveLocked({ fileName: 'My-Computer.endstate' })).toMatchObject({ saved: true, path: '/test/profiles/My-Computer.endstate', locked: true });
  });

  it('keeps the answer to the question for a password as a yes or a no, and nothing else', async () => {
    await openApp();
    expect(savePage()).toMatchObject({ canLock: true, savesWithoutPassword: false });
    act(() => savePage().onPasswordChoice!(true));
    await waitFor(() => expect(savePage().savesWithoutPassword).toBe(true));
    expect(loadSettings().savesWithoutPassword).toBe(true);
    act(() => savePage().onPasswordChoice!(false));
    await waitFor(() => expect(savePage().savesWithoutPassword).toBe(false));
  });

  it.each([['/home/example/Documents/Endstate', true], ['/home/example/OneDrive/Endstate', false], ['/run/media/example/Stick', false]])('tells the page whether the folder of the saves is on the own disk: %s', async (path, is) => {
    cache = '/home/example/.cache/endstate/captures';
    await openApp({}, [], { savesWithoutPassword: true, storageDestination: { kind: 'folder', path } });
    expect(savePage()).toMatchObject({ savesWithoutPassword: true, isFolderOnOwnDisk: is });
  });

  it.each([['the folder of the saves', {}], ['"Replace"', { replaces: true }], ['another folder', { place: 'elsewhere' }]])('is not locked into a folder that Endstate empties: %s', async (_, more) => {
    await openApp();
    vi.mocked(saveDialog).mockResolvedValue(PLACE);
    const before = host().getMockImplementation()!;
    host().mockImplementation(async (command, args) => { if (command === 'refuse_own_cache') throw 'Endstate empties this folder when it starts.'; return before(command, args); });
    const onLocking = vi.fn();
    await expect(saveLocked({ ...more, onLocking })).rejects.toThrow('Endstate empties this folder');
    expect(sentTo('refuse_own_cache')).toEqual([{ path: PLACE }]);
    expect(onLocking).not.toHaveBeenCalled();
    expect(asked().some(([command]) => command === 'lock')).toBe(false);
  });

  it('takes its readable capture away when the page lets go of it, but not from the lock and the kept save that read it', async () => {
    let endKeep = () => {};
    await openApp();
    engine.pause = async (command) => { if (command === 'saves') await new Promise<void>((resolve) => { endKeep = resolve; }); };
    await makeCapture(async (at) => { at(CAPTURE); return { outputPath: CAPTURE }; });
    await saveLocked({});
    await holdCaptures([]);
    expect(sentTo('delete_file_silent')).toEqual([]);
    await act(async () => { endKeep(); await new Promise((resolve) => { setTimeout(resolve, 20); }); });
    expect(sentTo('delete_file_silent')).toEqual([{ path: CAPTURE }]);
  });

  it('looks after each file that a look of the page writes', async () => {
    await openApp();
    await act(async () => savePage().onStartCapture());
    await holdCaptures([]);
    expect(sentTo('delete_file_silent')).toEqual([{ path: expect.stringMatching(/^\/test\/capture-cache\/capture_.+\.endstate$/) }]);
  });

  it('offers no password with an engine that cannot lock', async () => {
    await openApp({ capabilities: capabilitiesOf() });
    expect(savePage().canLock).toBe(false);
  });

  it('leaves the way without a password as it was', async () => {
    await openApp();
    const outcome = await save('my-computer.endstate');
    expect(outcome).toMatchObject({ saved: true, path: ORDINARY });
    expect(outcome).not.toHaveProperty('locked');
    expect(sentTo('copy_file')).toEqual([{ sourcePath: CAPTURE, destPath: ORDINARY }]);
    expect(asked().some(([command]) => command === 'lock')).toBe(false);
  });
});

describe('App: a file with a password that comes in', () => {
  const drop = (...paths: string[]) => act(async () => { pages.drop!({ payload: { type: 'drop', paths } }); await new Promise((resolve) => { setTimeout(resolve, 50); }); });

  it('stays where it is, whatever its name, and is not refused as another kind of file', async () => {
    await openApp({}, ['/mail/photo.jpg']);
    await drop('/mail/photo.jpg', '/mail/letter.txt');
    expect(setupPage().unlocking!.file).toEqual({ path: '/mail/photo.jpg', name: 'photo.jpg' });
    expect(sentTo('stage_save_file')).toEqual([]);
    expect(sentTo('import_profile')).toEqual([]);
  });

  it('asks for an update when the engine cannot open it', async () => {
    await openApp({ capabilities: capabilitiesOf() }, ['/mail/work.endstate']);
    await drop('/mail/work.endstate');
    expect(setupPage().tooOld).toMatchObject({ text: 'This save is locked, and this Endstate is too old to open it', act: { label: 'Update Endstate' } });
    expect(setupPage().unlocking!.file).toBeNull();
    expect(sentTo('stage_save_file')).toEqual([]);
  });

  const unlocking = () => setupPage().unlocking!;
  const openWith = (password: string) => act(async () => { await unlocking().open(password); });
  const WRONG = { code: 'SAVE_PASSWORD_WRONG', message: 'Said.' };

  it('tells a wrong password from a damaged file, and writes the password nowhere', async () => {
    const said = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level));
    let error: unknown = WRONG;
    await openApp({ fail: (command) => (command === 'unlock' ? error as never : null) }, ['/mail/work.endstate']);
    await drop('/mail/work.endstate');
    await openWith(PASSWORD);
    expect(unlocking().work).toMatchObject({ phase: 'failed', failure: { kind: 'wrong-password' } });
    error = { code: 'MANIFEST_PARSE_ERROR', message: 'Said.', detail: { reason: 'damaged' } };
    await openWith(PASSWORD);
    expect(unlocking().work).toMatchObject({ phase: 'failed', failure: { kind: 'damaged' } });
    expect(JSON.stringify([unlocking().work, { ...localStorage }, host().mock.calls, asked(), window.location.href, said.map((spy) => spy.mock.calls.map((call) => call.map(String)))])).not.toContain('quiet lamps');
  });

  it('forgets the question when the person leaves the setup', async () => {
    await openApp({ fail: (command) => (command === 'unlock' ? WRONG : null) }, ['/mail/work.endstate']);
    await drop('/mail/work.endstate');
    await openWith(PASSWORD);
    act(() => setupPage().onBack());
    await waitFor(() => expect(unlocking()).toMatchObject({ file: null, work: { phase: 'asks' } }));
  });

  it('removes an opened save without a word when the person goes to the first screen before a setup', async () => {
    await openApp({}, ['/mail/work.endstate']);
    await drop('/mail/work.endstate');
    await openWith(PASSWORD);
    expect(unlocking().file).toBeNull();
    act(() => setupPage().onPark!());
    await waitFor(() => expect(sentTo('remove_opened_save_folder')).toEqual([{ folder: OPENED, afterSetup: false }]));
  });

  it('is marked in the list before the list is there, and asks for its password', async () => {
    const PATH = '/test/profiles/work (locked).endstate';
    await openApp({ files: [PATH] }, [PATH]);
    await waitFor(() => expect(setupPage().profiles).toEqual([expect.objectContaining({ path: PATH, locked: true })]));
    await act(async () => { setupPage().onUnlock!(PATH); await Promise.resolve(); });
    await waitFor(() => expect(unlocking().file?.path).toBe(PATH));
  });

  it('asks for the password once more when the person removed the copy and goes on', async () => {
    await openApp();
    const profile = await openLockedSave(loadSettings(), '/mail/work (locked).endstate', PASSWORD);
    expect(setupPage().onSaveGone!(profile.path)).toBe(false);
    await act(async () => { await setupPage().onApply!(profile, { manifestHash: 'hash', everyApp: true } as never).catch(() => undefined); });
    await act(async () => { await setupPage().copies!.onRemove(OPENED); });
    expect(sentTo('remove_opened_save_folder')).toEqual([{ folder: OPENED, afterSetup: true }]);
    expect(setupPage().copies!.folderOf(profile.path)).toBe(OPENED);
    act(() => { expect(setupPage().onSaveGone!(profile.path)).toBe(true); });
    await waitFor(() => expect(unlocking().file?.path).toBe('/mail/work (locked).endstate'));
  });

  it('writes the logs of an opened save into its folder, and marks that before a setup', async () => {
    await openApp();
    const profile = await openLockedSave(loadSettings(), '/mail/work (locked).endstate', PASSWORD);
    await act(async () => { await setupPage().onPreview!(profile, {} as never).catch(() => undefined); });
    const folders = () => sentTo('ensure_dir').map(({ path }) => path as string).filter((path) => path.includes('/Runs/'));
    expect(folders()).toEqual([expect.stringContaining(`${OPENED}/Runs/`)]);
    expect(JSON.stringify({ ...localStorage })).not.toContain('opened-saves');
    expect(sentTo('keep_opened_save_folder')).toEqual([]);

    const order: string[] = [];
    const before = host().getMockImplementation()!;
    host().mockImplementation(async (command, args) => { if (command === 'keep_opened_save_folder') order.push('mark'); return before(command, args); });
    engine.before = (command) => { order.push(command); };
    await act(async () => { await setupPage().onApply!(profile, { manifestHash: 'hash', everyApp: true } as never).catch((err: unknown) => order.push(String(err))); });
    expect(order.slice(0, 2)).toEqual(['mark', 'apply']);
    expect(folders().every((path) => path.startsWith(`${OPENED}/Runs/`))).toBe(true);
    act(() => setupPage().onSaveLeft!(profile.path));
    expect(sentTo('remove_opened_save_folder')).toEqual([]);
  });

  it('reads and adds the extensions and tools of the opened save, and keeps them in its history without the password', async () => {
    const LOCKED = '/mail/work (locked).endstate';
    const capabilities = withLock('linux');
    Object.assign(capabilities.features as object, { additions: true });
    await openApp({ capabilities }, [], undefined, { apps: [], additions: [{ kind: 'npm', name: 'example-grep', version: '1.0.0', status: 'can_install', shop: 'npm' }] });
    const profile = await openLockedSave(loadSettings(), LOCKED, PASSWORD);
    const look = await act(async () => setupPage().onPreview!(profile, {} as never));
    expect(look).toMatchObject({ additions: [{ name: 'example-grep', status: 'can_install' }] });
    await act(async () => { await setupPage().onApply!(profile, { everyApp: true, selectedModules: [], additions: ['npm:example-grep'] } as never); });
    const runs = engine.runs;
    expect(runs[runs.length - 1]).toEqual(expect.arrayContaining([profile.path, 'npm:example-grep']));
    expect(JSON.stringify(runs)).not.toContain(LOCKED);
    const written = sentTo('write_text_file').filter(({ path }) => (path as string).endsWith('summary.json'));
    expect(written.length).toBeGreaterThan(0);
    expect(JSON.parse(written[written.length - 1].content as string)).toMatchObject({ lockedPath: LOCKED, additions: [{ kind: 'npm', name: 'example-grep' }] });
    expect(written.every(({ path }) => (path as string).startsWith(`${OPENED}/Runs/`))).toBe(true);
    expect(JSON.stringify([host().mock.calls, runs, asked(), { ...localStorage }])).not.toContain('quiet lamps');
  });

  it('removes an opened save when the page leaves it, and leaves an ordinary one alone', async () => {
    await openApp();
    const profile = await openLockedSave(loadSettings(), '/mail/work (locked).endstate', PASSWORD);
    act(() => setupPage().onSaveLeft!('/test/profiles/a.endstate'));
    expect(sentTo('remove_opened_save_folder')).toEqual([]);
    act(() => setupPage().onSaveLeft!(profile.path));
    expect(sentTo('remove_opened_save_folder')).toEqual([{ folder: OPENED, afterSetup: false }]);
    expect(sentTo('clean_opened_saves')).toHaveLength(1);
  });
});
