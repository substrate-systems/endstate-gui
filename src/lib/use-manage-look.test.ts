import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useManageLook } from './use-manage-look';
import { fileIsSaved } from './computer-state';
import { useKnownApps, useProgramsHere } from './known-apps';
import type { AppSettings } from '../settings';
import { runEngineStreaming } from './engine';
import { runEndstateOnce } from './engine-exec';

type Call = { command: string; args: string[]; answer: (data: unknown) => void; fail: (code: string, message: string, detail?: object) => void; event: (event: object) => void; crash: () => void };

const calls: Call[] = [];

beforeEach(() => {
  calls.length = 0;
  (window as any).__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateOnce: (settings: unknown, command: string, args: string[]) => (window as any).__ENDSTATE_MOCK_ENGINE__.runEndstateStreaming(settings, command, args),
    runEndstateStreaming: (_settings: unknown, command: string, args: string[], _onEvent?: unknown, options?: any) =>
      new Promise((resolve, reject) => {
        const end = (success: boolean, data: unknown, error: unknown) =>
          resolve({ envelope: { schemaVersion: '1.0', command, success, data, error }, exitCode: success ? 0 : 1, stdout: '', stderr: '', ndjsonEvents: [] });
        calls.push({
          command, args,
          answer: (data) => end(true, data, null),
          fail: (code, message, detail) => end(false, null, { code, message, detail }),
          event: (event) => options?.onNdjsonEvent?.(event),
          crash: () => reject(new Error('Command timed out')),
        });
      }),
  };
});
afterEach(() => { delete (window as any).__ENDSTATE_MOCK_ENGINE__; });

const SCAN = { apps: [{ source: 'winget', ref: 'Example.Notes', name: 'Example Notes', installed: true }], sources: [{ source: 'winget', status: 'succeeded' }] };
const UPDATES = {
  checkedAt: '2031-05-04T09:10:00Z', count: 1, updates: [{ source: 'winget', ref: 'Example.Notes', version: '1', available: '2' }],
  notChecked: [], sources: [{ source: 'winget', status: 'succeeded' }],
};
const failed = (reason: string) => ({ ...UPDATES, count: 0, updates: [], sources: [{ source: 'winget', status: 'failed', reason }] });
const WAITING = { version: 1, runId: 'r', timestamp: 't', event: 'waiting', for: 'package-managers' };

function open(props: Partial<Parameters<typeof useManageLook>[0]> = {}) {
  const onChecked = vi.fn();
  const hook = renderHook((given: Parameters<typeof useManageLook>[0]) => useManageLook(given), {
    initialProps: { settings: {} as AppSettings, canLookForUpdates: true, keepsSaves: false, save: '', saveMark: '', linux: false, open: true, idle: true, onChecked, ...props },
  });
  const set = (more: Partial<Parameters<typeof useManageLook>[0]>) =>
    hook.rerender({ settings: {} as AppSettings, canLookForUpdates: true, keepsSaves: false, save: '', saveMark: '', linux: false, open: true, idle: true, onChecked, ...props, ...more });
  return { ...hook, set, onChecked };
}

const next = (count: number) => waitFor(() => expect(calls).toHaveLength(count));

describe('the look at this computer', () => {
  it('starts nothing before a person opens the screen', () => {
    open({ open: false });
    expect(calls).toHaveLength(0);
  });

  it('scans first, then looks for updates, and shows the apps in between', async () => {
    const { result, onChecked } = open({ save: 'C:/saves/example.zip' });
    expect(calls.map(({ command, args }) => [command, args])).toEqual([['scan', ['--manifest', 'C:/saves/example.zip']]]);
    expect(result.current.look?.apps).toEqual({ phase: 'scanning' });
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    expect(calls[1]).toMatchObject({ command: 'updates', args: [] });
    expect(result.current.look?.apps.phase).toBe('answered');
    expect(result.current.look?.updates).toEqual({ phase: 'looking' });
    await act(async () => calls[1].answer(UPDATES));
    expect(result.current.look?.updates.phase).toBe('answered');
    expect(onChecked).toHaveBeenCalledWith({ checkedAt: result.current.look!.at, count: 1 });
    expect(calls).toHaveLength(2);
  });

  it('does not count an update for the start screen that waits for a restart', async () => {
    const { result, onChecked } = open();
    await act(async () => calls[0].answer({ ...SCAN, restartDue: [{ source: 'winget', ref: 'Example.Notes', name: 'Notes', since: '2031-05-04T08:00:00Z' }] }));
    await next(2);
    await act(async () => calls[1].answer(UPDATES));
    expect(onChecked).toHaveBeenLastCalledWith({ checkedAt: result.current.look!.at, count: 0 });
  });

  it('scans without a save when there is none', () => {
    open();
    expect(calls[0].args).toEqual([]);
  });

  it('says that it waits for another run, in both commands', async () => {
    const { result } = open();
    act(() => calls[0].event(WAITING));
    expect(result.current.look?.apps).toEqual({ phase: 'scanning', waiting: {} });
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    act(() => calls[1].event({ ...WAITING, since: '2031-05-04T13:00:03Z', items: [{ id: 'Example.Paint', driver: 'winget' }] }));
    expect(result.current.look?.updates).toEqual({ phase: 'looking', waiting: { app: { source: 'winget', ref: 'Example.Paint' }, since: '2031-05-04T13:00:03Z' } });
  });

  it('names the installer that is in the way of the scan', async () => {
    const { result } = open();
    const installer = { source: 'winget', ref: 'Example.Paint', name: 'Example Paint', since: '2031-05-04T13:00:03Z' };
    await act(async () => calls[0].fail('INSTALLER_RUNNING', 'Example Paint is still being updated.', installer));
    expect(result.current.look?.apps).toMatchObject({ phase: 'failed', installer: { source: 'winget', name: 'Example Paint', since: installer.since } });
  });

  it('shows the message of the engine when the scan fails, and looks for no updates', async () => {
    const { result } = open();
    await act(async () => calls[0].fail('INTERNAL_ERROR', 'The list of apps could not be read.'));
    expect(result.current.look?.apps).toEqual({ phase: 'failed', message: 'The list of apps could not be read.' });
    expect(calls).toHaveLength(1);
  });

  it('refuses an answer outside the contract', async () => {
    const { result } = open();
    await act(async () => calls[0].answer({ ...SCAN, apps: undefined }));
    expect(result.current.look?.apps).toEqual({ phase: 'failed', message: 'Endstate cannot read the answer of its engine.' });
  });

  it('shows the apps without changes when the save cannot be read', async () => {
    const { result } = open({ save: 'C:/saves/gone.zip' });
    await act(async () => calls[0].fail('MANIFEST_NOT_FOUND', 'The file does not exist.'));
    await next(2);
    expect(calls[1]).toMatchObject({ command: 'scan', args: [] });
    await act(async () => calls[1].answer(SCAN));
    expect(result.current.look?.apps).toMatchObject({ phase: 'answered', saveError: 'The file does not exist.' });
  });

  it('keeps the apps when the look for updates fails', async () => {
    const { result, onChecked } = open();
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    await act(async () => calls[1].crash());
    expect(result.current.look?.apps.phase).toBe('answered');
    expect(result.current.look?.updates).toEqual({ phase: 'failed', message: 'The engine gave no answer.' });
    expect(onChecked).not.toHaveBeenCalled();
  });

  it('does not ask an engine for updates that cannot look for them', async () => {
    const { result } = open({ canLookForUpdates: false });
    await act(async () => calls[0].answer(SCAN));
    expect(result.current.look?.updates).toEqual({ phase: 'unsupported' });
    expect(calls).toHaveLength(1);
  });

  it('looks for updates again when another command stopped it, three times at most', async () => {
    const { result } = open();
    await act(async () => calls[0].answer(SCAN));
    for (let i = 1; i <= 4; i++) {
      await next(i + 1);
      await act(async () => calls[i].answer(failed('stopped')));
    }
    expect(calls).toHaveLength(5);
    expect(result.current.look?.updates.phase).toBe('answered');
  });

  const HALF = { ...SCAN, sources: [{ source: 'winget', status: 'failed', reason: 'stopped' }] };

  it('scans again for a person who comes back after the scan gave way to a save', async () => {
    const { set } = open();
    set({ open: false });
    await act(async () => calls[0].answer(HALF));
    expect(calls).toHaveLength(1);
    set({ open: true });
    await next(2);
    expect(calls[1].command).toBe('scan');
  });

  it('scans again at once when the screen is still open, three times at most', async () => {
    const { result } = open();
    for (let i = 0; i <= 3; i++) {
      await next(i + 1);
      expect(calls[i].command).toBe('scan');
      await act(async () => calls[i].answer(HALF));
    }
    await next(5);
    expect(calls[4].command).toBe('updates');
    expect(result.current.look?.apps.phase).toBe('answered');
  });

  it('goes on with the updates when the person comes back, not before', async () => {
    const { result, set } = open();
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    set({ open: false });
    await act(async () => calls[1].answer(failed('stopped')));
    expect(calls).toHaveLength(2);
    expect(result.current.look?.updates).toEqual({ phase: 'looking' });
    set({ open: true });
    await next(3);
    expect(calls[2].command).toBe('updates');
  });

  it('asks for no updates while nobody looks', async () => {
    const { set } = open();
    set({ open: false });
    await act(async () => calls[0].answer(SCAN));
    expect(calls).toHaveLength(1);
    set({ open: true });
    await next(2);
    expect(calls[1].command).toBe('updates');
  });

  it('does not scan again for a person who comes back soon', async () => {
    const { result, set } = open();
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    await act(async () => calls[1].answer(UPDATES));
    set({ open: false });
    set({ open: true });
    expect(calls).toHaveLength(2);
    expect(result.current.look?.updates.phase).toBe('answered');

    const later = Date.now() + 10 * 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    // Something closes over the screen, which is no wish for a new look.
    set({ idle: false });
    set({ idle: true });
    expect(calls).toHaveLength(2);
    set({ open: false });
    set({ open: true });
    await next(3);
    expect(calls[2].command).toBe('scan');
    expect(result.current.last).not.toBeNull();
    vi.restoreAllMocks();
  });

  it('names the apps while they come, and keeps them for the next look', async () => {
    open();
    const { result: programs } = renderHook(useProgramsHere);
    act(() => calls[0].event({ version: 1, runId: 'r', timestamp: 't', event: 'installed-app', name: 'Example Notes' }));
    await waitFor(() => expect(programs.current.has('Example Notes')).toBe(true));
    await act(async () => calls[0].answer({ ...SCAN, changes: {}, apps: [{ ...SCAN.apps[0], change: 'same' }, { source: 'winget', ref: 'Example.Gone', name: 'Example Gone', installed: false, change: 'gone' }] }));
    expect(renderHook(useKnownApps).result.current.apps.map(({ name }) => name)).toEqual(['Example Notes']);
  });

  it('keeps the programs that the answer does not have, and their icons, until the next look', async () => {
    const { result } = open();
    const icon = 'data:image/png;base64,iVBORw0KGgo=';
    const named = (more: object) => calls[0].event({ version: 1, runId: 'r', timestamp: 't', event: 'installed-app', ...more } as never);
    act(() => { named({ name: 'Example Notes' }); named({ name: 'Harbour Scanner', maker: 'Harbour', appVersion: '2.0' }); named({ name: 'Endstate' }); named({ name: 'Example Notes', icon }); });
    await act(async () => calls[0].answer(SCAN));
    const apps = result.current.look!.apps;
    expect(apps).toMatchObject({ answer: { programs: [{ name: 'Harbour Scanner', maker: 'Harbour', version: '2.0' }] } });
    expect(apps.phase === 'answered' && apps.answer.apps.find(({ name }) => name === 'Example Notes')?.icon).toBe(icon);
    // They are no apps of the engine, so no other screen gets them.
    expect(renderHook(useKnownApps).result.current.apps.map(({ name }) => name)).not.toContain('Harbour Scanner');
  });

  it('gives the updates of a package manager while another one still looks', async () => {
    const { result, onChecked } = open();
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    const said = { version: 1, runId: 'r', timestamp: '2031-05-04T09:10:00Z', event: 'updates' };
    act(() => calls[1].event({ ...said, sources: UPDATES.sources, updates: UPDATES.updates, notChecked: [], remaining: ['chocolatey'] }));
    expect(result.current.look?.updates).toMatchObject({ phase: 'looking', soFar: { remaining: ['chocolatey'], answer: { updates: [{ ref: 'Example.Notes' }] } } });
    // An event that nobody can read says nothing, and takes nothing away.
    act(() => calls[1].event({ ...said, sources: [{ source: 'chocolatey', status: 'succeeded' }], updates: { odd: true }, remaining: [] }));
    expect(result.current.look?.updates).toMatchObject({ soFar: { remaining: ['chocolatey'] } });
    act(() => calls[1].event({ ...said, sources: [{ source: 'chocolatey', status: 'succeeded' }], updates: [{ source: 'chocolatey', ref: 'example', version: '1', available: '2' }], remaining: [] }));
    expect(result.current.look?.updates).toMatchObject({ soFar: { remaining: [], answer: { updates: [{ ref: 'Example.Notes' }, { ref: 'example' }] } } });
    // The start screen gets its number from the whole answer.
    expect(onChecked).not.toHaveBeenCalled();
    await act(async () => calls[1].answer(UPDATES));
    expect(onChecked).toHaveBeenCalledWith(expect.objectContaining({ count: 1 }));
  });

  it('starts no second look when a person comes back while the first one runs', async () => {
    const { set } = open();
    set({ open: false });
    set({ open: true });
    expect(calls).toHaveLength(1);
  });

  it('shows the last look while a new one scans, and not after a new save', async () => {
    const { result, set } = open({ save: 'a.zip' });
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    await act(async () => calls[1].answer(UPDATES));
    act(() => { void result.current.lookAgain(); });
    expect(result.current.last?.updates.phase).toBe('answered');
    await next(3);
    await act(async () => calls[2].answer(SCAN));
    await next(4);
    await act(async () => calls[3].answer(UPDATES));
    set({ save: 'b.zip' });
    await next(5);
    expect(calls[4].args).toEqual(['--manifest', 'b.zip']);
    expect(result.current.last).toBeNull();
  });

  it('scans again when the save changed under the same path, and asks for no updates in between', async () => {
    const { result, set } = open({ save: 'a.zip', saveMark: '1' });
    set({ save: 'a.zip', saveMark: '2' });
    expect(calls).toHaveLength(1);
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    expect(calls[1]).toMatchObject({ command: 'scan', args: ['--manifest', 'a.zip'] });
    expect(result.current.last).toBeNull();
  });

  /** Runs a command as the save, the set up, "Undo" and "Go back" of the app do. */
  const run = (command: string) => (['revert', 'rollback'].includes(command)
    ? runEndstateOnce({} as AppSettings, command, [])
    : runEngineStreaming({} as AppSettings, command, [], () => {}));

  it.each(['apply', 'revert', 'rollback'])('shows no look that %s made old, in no phase', async (command) => {
    const { result, set, onChecked } = open({ save: 'a.zip' });
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    expect(result.current.look?.apps.phase).toBe('answered');
    // The look for updates still runs when the person leaves, and when they come back.
    set({ save: 'a.zip', open: false });
    await act(async () => { void run(command); });
    await next(3);
    expect(result.current).toMatchObject({ look: null, last: null });
    await act(async () => calls[2].answer({}));
    set({ save: 'a.zip', open: true });
    expect(result.current).toMatchObject({ look: null, last: null });
    await act(async () => calls[1].answer(UPDATES));
    await next(4);
    expect(calls[3].command).toBe('scan');
    expect(result.current).toMatchObject({ look: { apps: { phase: 'scanning' } }, last: null });
    // The door gets no number of the computer as it was.
    expect(onChecked).not.toHaveBeenCalled();
    await act(async () => calls[3].answer(SCAN));
    expect(result.current.look?.apps.phase).toBe('answered');
  });

  it('stays with its look while a save looks, and starts a new one when the file is there', async () => {
    const { result } = open({ save: 'a.zip' });
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    await act(async () => calls[1].answer(UPDATES));
    act(() => { void run('capture'); });
    await next(3);
    expect(result.current).toMatchObject({ look: { apps: { phase: 'answered' } }, held: true });
    await act(async () => calls[2].answer({}));
    expect(result.current).toMatchObject({ look: { apps: { phase: 'answered' } }, held: false });
    expect(calls).toHaveLength(3);
    act(() => fileIsSaved('b.zip'));
    await next(4);
    expect(calls[3].command).toBe('scan');
  });

  it('shows no error of a look that a change made old', async () => {
    const { result } = open({ save: 'a.zip' });
    act(() => { void run('apply'); });
    await next(2);
    await act(async () => calls[0].fail('INTERNAL_ERROR', 'The list could not be read.'));
    expect(result.current).toMatchObject({ look: null, held: true });
    await act(async () => calls[1].answer({}));
    await next(3);
    expect(result.current.look?.apps.phase).toBe('scanning');
  });

  it('starts no look while a command changes the computer, and one when it ends', async () => {
    const { result, set } = open({ open: false });
    act(() => { void run('apply'); });
    await next(1);
    set({ open: true });
    act(() => { void result.current.lookAgain(); });
    expect(calls).toHaveLength(1);
    expect(result.current).toMatchObject({ look: null, held: true });
    await act(async () => calls[0].answer({}));
    await next(2);
    expect(calls[1].command).toBe('scan');
    expect(result.current.held).toBe(false);
    await act(async () => calls[1].answer(SCAN));
  });

  it('does not look again when the app learns which save it is, and does when it is another one', async () => {
    const { result, set } = open({ save: 'a.zip', saveMark: null });
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    await act(async () => calls[1].answer(UPDATES));
    set({ save: 'a.zip', saveMark: '2031-05-04T09:00:00Z' });
    // The status of the daily check can also get lost and come back.
    set({ save: 'a.zip', saveMark: null });
    set({ save: 'a.zip', saveMark: '2031-05-04T09:00:00Z' });
    expect(calls).toHaveLength(2);
    expect(result.current.look?.updates.phase).toBe('answered');
    set({ save: 'a.zip', saveMark: '2031-05-05T09:00:00Z' });
    expect(result.current).toMatchObject({ look: { apps: { phase: 'scanning' } }, last: null });
    expect(calls).toHaveLength(3);
  });

  it.each([['apply', ['--dry-run']], ['verify', []], ['report', []]] as Array<[string, string[]]>)('stays with its look after %s %j, which changes nothing', async (command, args) => {
    const { result, set } = open({ save: 'a.zip' });
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    await act(async () => calls[1].answer(UPDATES));
    act(() => { void runEngineStreaming({} as AppSettings, command, args, () => {}); });
    await act(async () => calls[2].answer({}));
    set({ save: 'a.zip', open: false });
    set({ save: 'a.zip', open: true });
    expect(calls).toHaveLength(3);
    expect(result.current.look?.updates.phase).toBe('answered');
  });

  it('gives the door the number that the screen shows', async () => {
    const { onChecked } = open();
    await act(async () => calls[0].answer({ ...SCAN, apps: [{ ...SCAN.apps[0], neededByEndstate: true }] }));
    await next(2);
    await act(async () => calls[1].answer(UPDATES));
    expect(onChecked).toHaveBeenCalledWith(expect.objectContaining({ count: 0 }));
  });

  it.each([['the scan', '2099-05-04T09:10:00Z'], ['the look for updates', '2020-05-04T09:10:00Z']])('gives the door the time of %s when that is the older one', async (older, checkedAt) => {
    const { result, onChecked } = open();
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    await act(async () => calls[1].answer({ ...UPDATES, checkedAt }));
    expect(onChecked).toHaveBeenCalledWith({ checkedAt: older === 'the scan' ? result.current.look!.at : checkedAt, count: 1 });
  });

  it('keeps the older number when nobody could look, so a failure is no zero', async () => {
    const { onChecked } = open();
    await act(async () => calls[0].answer(SCAN));
    await next(2);
    await act(async () => calls[1].answer(failed('unreachable')));
    expect(onChecked).not.toHaveBeenCalled();
  });
});

describe('with an engine that keeps saves', () => {
  const LIST = { newest: { id: 'b', file: 'b.zip', madeAt: '2031-05-04T09:00:00Z' }, compareWith: { file: 'a.zip', answeredAt: '2031-05-01T09:00:00Z' }, unanswered: [], settings: 'by_hand', history: [] };
  const REFRESH = { at: '2031-05-04T09:10:00Z', localOnly: false, status: 'unchanged', notSaved: [], sources: [] };
  const commands = () => calls.map(({ command, args }) => [command, ...args].join(' '));

  it('compares with the save that the engine names, then looks for updates, and saves what changed at the end', async () => {
    const { result } = open({ keepsSaves: true, save: 'old.zip' });
    await act(async () => calls[0].answer(LIST));
    await act(async () => calls[1].answer(SCAN));
    expect(result.current.look).toMatchObject({ save: 'a.zip', apps: { phase: 'answered' }, updates: { phase: 'looking' } });
    await act(async () => calls[2].answer(UPDATES));
    // The updates are there before the save is done.
    expect(result.current.look).toMatchObject({ updates: { phase: 'answered' } });
    await act(async () => calls[3].answer(REFRESH));
    expect(commands()).toEqual(['saves list', 'scan --manifest a.zip', 'updates', 'saves refresh']);
    expect(result.current.look).toMatchObject({ kept: { list: { newest: { id: 'b' } }, refresh: { status: 'unchanged' } } });
  });

  it('reads the list again after it saved, and does not start a second look for that', async () => {
    const { result } = open({ keepsSaves: true });
    await act(async () => calls[0].answer(LIST));
    await act(async () => calls[1].answer(SCAN));
    await act(async () => calls[2].answer(UPDATES));
    await act(async () => calls[3].answer({ ...REFRESH, status: 'saved', save: { id: 'c', kind: 'automatic' } }));
    await act(async () => calls[4].answer({ ...LIST, newest: { ...LIST.newest, id: 'c' } }));
    expect(commands()).toEqual(['saves list', 'scan --manifest a.zip', 'updates', 'saves refresh', 'saves list']);
    expect(result.current.look?.kept?.list?.newest?.id).toBe('c');
  });

  it('does not save by itself while the person waits for something else', async () => {
    const { set } = open({ keepsSaves: true });
    await act(async () => calls[0].answer(LIST));
    await act(async () => calls[1].answer(SCAN));
    set({ open: false, idle: false });
    await act(async () => calls[2].answer(UPDATES));
    expect(calls).toHaveLength(3);
    // The start screen, where nothing waits for the engine.
    set({ open: false, idle: true });
    await next(4);
    expect(commands()[3]).toBe('saves refresh');
    await act(async () => calls[3].answer(REFRESH));
    set({ open: true, idle: true });
    expect(calls).toHaveLength(4);
  });

  it('compares with the save of the app and saves nothing before the first save that the engine keeps', async () => {
    open({ keepsSaves: true, save: 'old.zip' });
    await act(async () => calls[0].answer({ unanswered: [], settings: 'by_hand', history: [] }));
    await act(async () => calls[1].answer(SCAN));
    expect(commands()).toEqual(['saves list', 'scan --manifest old.zip', 'updates']);
  });

  it('shows the apps and says why when the list of saves is damaged', async () => {
    const { result } = open({ keepsSaves: true, save: 'old.zip' });
    await act(async () => calls[0].fail('MANIFEST_PARSE_ERROR', 'The list of saves is damaged.'));
    await act(async () => calls[1].answer(SCAN));
    expect(commands()).toEqual(['saves list', 'scan', 'updates']);
    expect(result.current.look?.apps).toMatchObject({ phase: 'answered', saveError: 'The list of saves is damaged.' });
  });

  it('says so when it could not save', async () => {
    const { result } = open({ keepsSaves: true });
    await act(async () => calls[0].answer(LIST));
    await act(async () => calls[1].answer(SCAN));
    await act(async () => calls[2].answer(UPDATES));
    await act(async () => calls[3].fail('MANIFEST_WRITE_FAILED', 'The disk is full.'));
    expect(result.current.look).toMatchObject({ kept: { list: { newest: { id: 'b' } }, notSaved: { message: 'Endstate could not finish its copy of the save.' } }, updates: { phase: 'answered' } });
  });

  it('looks again after "Save them", and shows nothing of the look before', async () => {
    const { result } = open({ keepsSaves: true });
    await act(async () => calls[0].answer(LIST));
    await act(async () => calls[1].answer(SCAN));
    await act(async () => calls[2].answer(UPDATES));
    await act(async () => { void runEngineStreaming({} as AppSettings, 'saves', ['refresh', '--by-hand'], () => {}); });
    await next(5);
    expect(result.current).toMatchObject({ look: null, last: null, held: true });
    // The automatic save of the old look ends, and nothing more is asked for it.
    await act(async () => calls[3].answer(REFRESH));
    await act(async () => calls[4].answer(REFRESH));
    await next(6);
    expect(commands().slice(3)).toEqual(['saves refresh', 'saves refresh --by-hand', 'saves list']);
  });
});
