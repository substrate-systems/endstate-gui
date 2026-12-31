import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ files: new Map<string, string>(), fails: '' }));
vi.mock('./tauri-bridge', () => ({
  isTauriRuntime: () => true,
  isEngineAvailable: () => true,
  invoke: vi.fn(async (command: string, args: Record<string, string>) => {
    if (host.fails === command) throw new Error(`${command} failed`);
    if (command === 'write_text_file') return void host.files.set(args.path, args.content);
    const runs = [...host.files].map(([path, content]) => ({ runId: path.split('/').slice(-2)[0], summary: JSON.parse(content) }));
    return { runs, total: runs.length };
  }),
}));

import type { ApplyAction } from '../types';
import type { AppEvent } from './apply-utils';
import { setupNote, setupStays, setupSteps, setupTitle } from './setup-history-words';
import { noteUndone, readSetups, setupRecord, takesBack, undoneNote, type SetupDone } from './setups-done';
import { undoneOf } from './undo-result';

const save = (folder: string, more: object = {}) => host.files.set(`/profiles/Runs/${folder}/summary.json`, JSON.stringify({
  runId: folder, command: 'apply', mode: 'apply', timestamp: '2031-05-04T09:00:00.000Z', outcome: 'success', profileName: 'desk', stateRunId: `run-${folder}`, counts: { installed: 3 }, ...more,
}));
const row = (more: Partial<ApplyAction>) => ({ id: 'x', status: 'installed', ...more }) as ApplyAction;
const setup = (more: Partial<SetupDone> = {}): SetupDone => ({ id: 'a', runId: 'run-a', name: 'desk', at: '2031-05-04T09:00:00.000Z', installed: 1, apps: [{ name: 'Maple Chat' }], restored: true, settingsOf: [], ...more });

beforeEach(() => {
  host.files.clear();
  host.fails = '';
});

describe('the file of a run', () => {
  it('has the apps that the run installed and the apps whose settings came', () => {
    const record = setupRecord({
      rows: [row({ id: 'maple', name: 'Maple Chat', ref: 'org.example.Maple', driver: 'flatpak' }), row({ id: 'cedar', name: 'Cedar', status: 'present' }), row({ id: 'fern' })],
      events: [{ kind: 'restore', restoreStatus: 'restored', module: 'apps.cedar' }, { kind: 'restore', restoreStatus: 'skipped', module: 'apps.oak' }] as AppEvent[],
      modules: [{ id: 'apps.cedar', displayName: 'Cedar' }, { id: 'apps.oak', displayName: 'Oak' }],
    });
    expect(record).toEqual({ apps: [{ name: 'Maple Chat', ref: 'org.example.Maple', source: 'flatpak' }, { name: 'fern' }], restored: true, settingsOf: ['Cedar'] });
    expect(setupRecord({ rows: [], events: [] })).toEqual({ apps: [], restored: false, settingsOf: [] });
  });

  it('leads to a list of the setups, without looks and saves', async () => {
    save('a', { dryRun: false, apps: [{ name: 'Maple Chat' }], restored: false });
    save('look', { dryRun: true });
    save('capture', { mode: 'capture' });
    save('old', { stateRunId: undefined });
    expect(await readSetups('/profiles')).toEqual([expect.objectContaining({ id: 'a', runId: 'run-a', installed: 1, restored: false })]);
  });

  it('keeps a setup in the list when what is written about it is damaged', async () => {
    save('a', { apps: 'none', undone: 'perhaps', settingsOf: 4 });
    expect(await readSetups('/profiles')).toEqual([expect.objectContaining({ id: 'a', apps: undefined, installed: 3, settingsOf: [], undone: undefined })]);
  });

  it('says what went back, one part after the other', async () => {
    save('a');
    save('b');
    await noteUndone('/profiles', 'run-a', 'settings');
    expect((await readSetups('/profiles')).map(({ undone }) => undone)).toEqual(['settings', undefined]);
    await noteUndone('/profiles', 'run-a', 'settings');
    expect((await readSetups('/profiles'))[0].undone).toBe('settings');
    await noteUndone('/profiles', 'run-a', 'apps');
    expect((await readSetups('/profiles'))[0].undone).toBe('all');
  });

  it('does not make an undo fail when the note cannot be written', async () => {
    save('a');
    host.fails = 'write_text_file';
    await expect(noteUndone('/profiles', 'run-a', 'all')).resolves.toBeUndefined();
    host.fails = 'list_saved_runs';
    await expect(noteUndone('/profiles', 'run-a', 'all')).resolves.toBeUndefined();
    await expect(readSetups('/profiles')).rejects.toThrow();
  });
});

describe('what can go back', () => {
  it.each<[string, Partial<SetupDone>, boolean, string | null]>([
    ['a whole setup', {}, true, 'run'],
    ['its settings alone, where apps stay', {}, false, 'settings'],
    ['nothing where apps stay and no settings came', { restored: false }, false, null],
    ['nothing where nobody wrote down whether settings came', { restored: undefined, apps: undefined }, false, null],
    ['a setup of an older Endstate', { restored: undefined, apps: undefined }, true, 'run'],
    ['nothing twice', { undone: 'all' }, true, null],
    ['the apps after the settings', { undone: 'settings' }, true, 'run'],
    ['no settings twice', { undone: 'settings' }, false, null],
    ['nothing without the name of the run', { runId: undefined }, true, null],
    ['nothing of a setup that changed nothing', { apps: [], restored: false }, true, null],
  ])('%s', (_, more, canRemoveApps, what) => expect(takesBack(setup(more), canRemoveApps)).toBe(what));

  it('is all only when the engine has nothing left to do', () => {
    expect(undoneOf({ apps: 'closed', settings: 'closed' })).toBe('all');
    expect(undoneOf({ apps: 'closed' }, true)).toBe('all');
    expect(undoneOf({ apps: 'closed' })).toBe('apps');
    expect(undoneOf({ settings: 'closed' })).toBe('settings');
    expect(undoneOf({ apps: 'open', settings: 'closed' })).toBeNull();
    expect(undoneOf({})).toBeNull();
  });
});

describe('the words', () => {
  it('name the save, and what went back of a setup', () => {
    expect([setupTitle({ name: 'desk' }), setupTitle({ name: 'my desk' }), setupTitle({})]).toEqual(['Set up from desk', 'Set up from “my desk”', 'Set up this computer']);
    expect([undoneNote(setup()), undoneNote(setup({ undone: 'all' })), undoneNote(setup({ undone: 'settings' })), undoneNote(setup({ undone: 'settings', apps: [] })), undoneNote(setup({ undone: 'apps' }))])
      .toEqual([null, 'undone', 'settings undone', 'undone', 'apps undone']);
    const now = new Date('2031-06-04T09:00:00Z');
    expect(setupNote(setup({ installed: 0, apps: [], settingsOf: ['Oak'] }), now)).toMatch(/, settings of 1 app$/);
    expect(setupNote(setup({ installed: 0, apps: [], restored: false }), now)).toMatch(/, nothing new$/);
  });

  it('leave out the ending of the file', () => {
    expect([setupTitle({ name: 'my-computer.endstate' }), setupTitle({ name: 'desk.v2.zip' }), setupTitle({ name: 'desk.v2' })]).toEqual(['Set up from my-computer', 'Set up from desk.v2', 'Set up from desk.v2']);
  });

  it('say on Windows that the apps stay, and why there is no undo', () => {
    expect(setupStays(setup(), 'settings', true)).toMatch(/^The apps stay/);
    expect(setupStays(setup({ restored: false }), null, true)).toBe('There is no undo for this. The apps stay, and you can remove them in the Windows settings.');
    expect(setupStays(setup({ installed: 0, apps: [], restored: false }), null, false)).toBe('Nothing was installed, so there is nothing to undo');
    expect(setupStays(setup(), 'run', false)).toBeNull();
  });

  it('have one line for each app', () => {
    expect(setupSteps(setup({ settingsOf: ['Maple Chat', 'Fern'] }))).toEqual([{ name: 'Fern', note: 'Settings put in place' }, { name: 'Maple Chat', ref: undefined, note: 'Installed, with its settings' }]);
  });

  it('have the short name of an app, also where the old computer had its version in the name', () => {
    const [app] = setup().apps!;
    const steps = setupSteps(setup({ apps: [{ ...app, name: 'Maple Chat 4.2.1 (x64 en-US)' }], settingsOf: ['Maple Chat 4.2.1 (x64 en-US)'] }));
    expect(steps.map(({ name, note }) => [name, note])).toEqual([['Maple Chat', 'Installed, with its settings']]);
  });
});
