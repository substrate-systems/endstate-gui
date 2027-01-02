import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ files: new Map<string, string>(), fails: '', copies: [] as string[] }));
vi.mock('./opened-saves', async (load) => ({ ...(await load<object>()), readableCopies: () => host.copies }));
vi.mock('./tauri-bridge', () => ({
  isTauriRuntime: () => true,
  isEngineAvailable: () => true,
  invoke: vi.fn(async (command: string, args: Record<string, string>) => {
    if (host.fails === command) throw new Error(`${command} failed`);
    if (command === 'write_text_file') return void host.files.set(args.path, args.content);
    if (command !== 'list_saved_runs') return null;
    const runs = [...host.files].filter(([path]) => path.startsWith(`${args.runsDirectory}/`)).map(([path, content]) => ({ runId: path.split('/').slice(-2)[0], summary: JSON.parse(content) }));
    return { runs, total: runs.length };
  }),
}));

import type { ApplyAction } from '../types';
import type { AppEvent } from './apply-utils';
import { setupNote, setupStays, setupSteps, setupTitle } from './setup-history-words';
import { changedNothing, keepSetupsOf, mayUseHomeManager, noteUndone, readCutOff, readSetups, setupRecord, takesBack, undoneNote, withApps, type SetupDone } from './setups-done';
import type { SetupUndo } from './undo-result';
import { undoNoteOf, undoneOf, type UndoResult } from './undo-result';

const save = (folder: string, more: object = {}) => host.files.set(`/profiles/Runs/${folder}/summary.json`, JSON.stringify({
  runId: folder, command: 'apply', mode: 'apply', timestamp: '2031-05-04T09:00:00.000Z', outcome: 'success', profileName: 'desk', stateRunId: `run-${folder}`, counts: { installed: 3 }, ...more,
}));
const row = (more: Partial<ApplyAction>) => ({ id: 'x', status: 'installed', ...more }) as ApplyAction;
const setup = (more: Partial<SetupDone> = {}): SetupDone => ({ id: 'a', runId: 'run-a', name: 'desk', at: '2031-05-04T09:00:00.000Z', installed: 1, apps: [{ name: 'Maple Chat' }], restored: true, settingsOf: [], ...more });

beforeEach(() => {
  host.files.clear();
  host.fails = '';
  host.copies = [];
});

describe('a setup whose end nobody saw', () => {
  const at = (hour: number) => ({ timestamp: `2031-05-04T0${hour}:00:00.000Z` });
  it.each([
    ['is the last one', {}, 'b'],
    ['went back', { undone: 'all' }, null],
    ['went back in part', { undoneAs: 'partly' }, null],
    ['was a try', { dryRun: true, unfinished: undefined }, null],
  ])('%s', async (_, more, expected) => {
    save('a', at(7));
    save('b', { ...at(8), unfinished: true, ...more });
    save('look', { ...at(9), mode: 'preview' });
    expect((await readCutOff('/profiles'))?.id ?? null).toBe(expected);
  });

  it('is old news after a later setup', async () => {
    save('a', { ...at(7), unfinished: true });
    save('b', at(8));
    expect(await readCutOff('/profiles')).toBeNull();
  });
});

describe('a setup from a save with a password', () => {
  const FOLDER = '/data/opened-saves/opened-1';
  const beside = (id: string, more: object = {}) => {
    save(id, { profilePath: `${FOLDER}/work.endstate`, lockedPath: '/stick/work (locked).endstate', ...more });
    const from = `/profiles/Runs/${id}/summary.json`;
    host.files.set(`${FOLDER}/Runs/${id}/summary.json`, host.files.get(from)!);
    host.files.delete(from);
  };

  it('is in the history and can be the one that was cut off, with its runs beside the copy', async () => {
    host.copies = [FOLDER];
    save('a', { timestamp: '2031-05-04T07:00:00.000Z' });
    beside('b', { unfinished: true });
    expect((await readSetups('/profiles')).map(({ id }) => id)).toEqual(['b', 'a']);
    expect(await readCutOff('/profiles')).toMatchObject({ id: 'b', lockedPath: '/stick/work (locked).endstate' });
  });

  it('stays in the history when the copy goes, and a look does not', async () => {
    host.copies = [FOLDER];
    beside('b', { artifactPaths: { logFile: `${FOLDER}/Runs/b/run.log` } });
    beside('look', { mode: 'preview' });
    await keepSetupsOf(FOLDER, '/profiles');
    host.copies = [];
    expect((await readSetups('/profiles')).map(({ id }) => id)).toEqual(['b']);
    expect(host.files.get('/profiles/Runs/b/summary.json')).not.toContain('run.log');
    expect(host.files.has('/profiles/Runs/look/summary.json')).toBe(false);
  });

  it.each([
    ['had none', {}, false],
    ['had some', { homeManager: true }, true],
    ['had an end that nobody saw', { unfinished: true }, true],
  ])('says whether a later save can need the copy: the setup %s', async (_, more, expected) => {
    beside('b', more);
    expect(await mayUseHomeManager(FOLDER)).toBe(expected);
  });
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
    const begun = [{ kind: 'restore', restoreStatus: 'restoring', module: 'apps.cedar' }] as AppEvent[];
    expect(setupRecord({ rows: [], events: begun, settingsUnsaid: true }).restored).toBeUndefined();
    expect(setupRecord({ rows: [], events: [...begun, { kind: 'restore', restoreStatus: 'restored', module: 'apps.oak' } as AppEvent], settingsUnsaid: true }).restored).toBe(true);
  });

  it('keeps where the settings of each app went, so that an undo can name the app', async () => {
    const restore = (module: string, target: string) => ({ kind: 'restore', restoreStatus: 'restored', module, target });
    const { settingPlaces } = setupRecord({
      rows: [], events: [restore('apps.cedar', 'C:\\Example\\a.xml'), restore('apps.cedar', 'C:\\Example\\a.xml'), restore('apps.unknown', 'C:\\Example\\b.xml')] as AppEvent[],
      modules: [{ id: 'apps.cedar', displayName: 'Cedar' }],
    });
    expect(settingPlaces).toEqual([{ app: 'Cedar', paths: ['C:\\Example\\a.xml'] }]);

    save('a', { settingPlaces });
    const item = (targetPath: string) => ({ id: targetPath, targetPath, type: 'revert', status: 'skip', reason: null });
    const answer = { success: true, envelope: { data: { dryRun: false, results: [item('\\\\?\\C:\\example\\A.xml'), item('C:\\Example\\b.xml')] } } } as never;
    const named = (said: Awaited<ReturnType<typeof withApps>>) => (said.success ? said.envelope.data.results?.map(({ app }) => app) : null);
    expect(named(await withApps(async () => '/profiles', answer))).toEqual(['Cedar', undefined]);
    // Without the files of the setups, the undo says what it says.
    host.fails = 'list_saved_runs';
    expect(await withApps(async () => '/profiles', answer)).toBe(answer);
  });

  it('keeps where a setup wrote nothing, so that its undo does not say that something stayed', async () => {
    const restore = (restoreStatus: string, target: string) => ({ kind: 'restore', restoreStatus, module: 'apps.cedar', target });
    const { unwritten } = setupRecord({
      rows: [], events: [restore('restored', 'C:\\Example\\a.xml'), restore('skipped_missing_source', 'C:\\Example\\b.xml'), restore('skipped_up_to_date', 'C:\\Example\\c.xml'),
        restore('failed', 'C:\\Example\\d.xml'), restore('skipped_up_to_date', 'C:\\Example\\a.xml')] as AppEvent[],
    });
    expect(unwritten).toEqual(['C:\\Example\\b.xml', 'C:\\Example\\c.xml']);

    save('a', { unwritten });
    save('b', { unwritten: ['C:\\Example\\d.xml'] });
    const item = (targetPath: string) => ({ id: targetPath, targetPath, type: 'revert', status: 'skip', reason: null });
    const marked = async (revertedRestoreRunId: string | null) => {
      const answer = { success: true, envelope: { data: { dryRun: false, revertedRestoreRunId, results: [item('\\\\?\\C:\\example\\B.xml'), item('C:\\Example\\d.xml')] } } } as never;
      const said = await withApps(async () => '/profiles', answer);
      return said.success ? said.envelope.data.results?.map((one) => !!one.unwritten) : null;
    };
    expect(await marked('run-a')).toEqual([true, false]);
    expect(await marked(null)).toEqual([false, false]);

    // On Linux, large and small letters are two files.
    save('linux', { unwritten: ['/example/Theme.ini'] });
    const undone = { success: true, envelope: { data: { dryRun: false, revertedRestoreRunId: 'run-linux', results: [item('/example/Theme.ini'), item('/example/theme.ini')] } } } as never;
    const said = await withApps(async () => '/profiles', undone);
    expect(said.success && said.envelope.data.results?.map((one) => !!one.unwritten)).toEqual([true, false]);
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
    await noteUndone('/profiles', 'run-a', { undone: 'settings' });
    expect((await readSetups('/profiles')).map(({ undone }) => undone)).toEqual(['settings', undefined]);
    await noteUndone('/profiles', 'run-a', { undone: 'settings' });
    expect((await readSetups('/profiles'))[0].undone).toBe('settings');
    await noteUndone('/profiles', 'run-a', { undone: 'apps' });
    expect((await readSetups('/profiles'))[0].undone).toBe('all');
  });

  it.each<[string, SetupUndo[], string | null, boolean]>([
    ['nothing of it', [{ undone: 'all', as: 'nothing' }], 'nothing was undone', false],
    ['a part of it, for good', [{ undone: 'all', as: 'partly' }], 'partly undone', false],
    ['a part of it, and more can go back', [{ as: 'partly' }], 'partly undone', true],
    ['the rest too', [{ as: 'partly' }, { undone: 'all' }], 'undone', false],
    ['a part, and then nothing more', [{ as: 'partly' }, { undone: 'all', as: 'nothing' }], 'partly undone', false],
    ['the settings, and of the apps nothing', [{ undone: 'settings' }, { undone: 'apps', as: 'nothing' }], 'partly undone', false],
  ])('says what the page of the undo said: %s', async (_, undos, note, canGoBack) => {
    save('a', { apps: [{ name: 'Maple Chat' }], restored: true });
    for (const undo of undos) await noteUndone('/profiles', 'run-a', undo);
    const [setup] = await readSetups('/profiles');
    expect([undoneNote(setup), !!takesBack(setup, true)]).toEqual([note, canGoBack]);
  });

  it('keeps which apps have a setting that stayed, also after the apps went back', async () => {
    save('a');
    await noteUndone('/profiles', 'run-a', { undone: 'settings', left: ['Maple Chat'] });
    await noteUndone('/profiles', 'run-a', { undone: 'apps' });
    expect((await readSetups('/profiles'))[0]).toMatchObject({ undone: 'all', undoneLeft: ['Maple Chat'] });
  });

  it('does not make an undo fail when the note cannot be written', async () => {
    save('a');
    host.fails = 'write_text_file';
    await expect(noteUndone('/profiles', 'run-a', { undone: 'all' })).resolves.toBeUndefined();
    host.fails = 'list_saved_runs';
    await expect(noteUndone('/profiles', 'run-a', { undone: 'all' })).resolves.toBeUndefined();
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

  it('has the answer of the page', () => {
    const page = (title: UndoResult['title'], more: Partial<UndoResult> = {}) => undoNoteOf({ title, changed: true, apps: 'closed', settings: 'closed', ...more });
    expect(page('Back to how it was')).toEqual({ undone: 'all' });
    expect(page('Partly undone')).toEqual({ undone: 'all', as: 'partly' });
    expect(page('Nothing was undone', { changed: false })).toEqual({ undone: 'all', as: 'nothing' });
    expect(page('Partly undone', { apps: 'open' })).toEqual({ as: 'partly' });
    expect(page('Undo ran into a problem', { apps: 'open' })).toEqual({ as: 'partly' });
    expect(page('Undo ran into a problem', { apps: 'open', changed: false })).toBeNull();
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
    expect(setupNote(setup({ installed: 0, apps: [], settingsOf: [], restored: undefined, unfinished: true }), now)).toMatch(/\d, not finished$/);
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

  it('deny the undo of a cut-off setup only when it brought no settings, and else name the way to it', () => {
    const cutOff = (over: Partial<SetupDone>) => setup({ unfinished: true, saveIsThere: true, ...over });
    const WAY = '“Undo changes”, on the page with your saves, shows what can go back';
    const REST = 'Open the save again to bring the rest. What is here is left alone';
    expect(setupStays(cutOff({ restored: false }), null, true)).toBe(`There is no undo for this. ${REST}`);
    for (const restored of [undefined, true]) {
      for (const onWindows of [true, false]) expect(setupStays(cutOff({ restored }), null, onWindows)).toBe(`${REST}. Some settings may have come back already. ${WAY}`);
    }
    // Without a name of the run, no button of this page can take the apps away.
    expect(setupStays(cutOff({ restored: false, runId: undefined }), null, false)).toBe(`${REST}. ${WAY}`);
    expect(setupStays(cutOff({}), 'run', false)).not.toContain('undo');
  });

  it('have one line for each app', () => {
    expect(setupSteps(setup({ settingsOf: ['Maple Chat', 'Fern'] }))).toEqual([{ name: 'Fern', note: 'Settings put in place' }, { name: 'Maple Chat', ref: undefined, note: 'Installed, with its settings' }]);
  });

  it('name each extension and tool, and where it went', () => {
    const additions = [{ kind: 'vscode', name: 'example.reader' }, { kind: 'npm', name: 'example-lint' }];
    const steps = (more: Partial<SetupDone> = {}) => setupSteps(setup({ additions, ...more })).filter(({ name }) => name.startsWith('example')).map(({ name, note, gone }) => [name, note, gone]);
    expect(steps()).toEqual([['example-lint', 'Installed with npm', undefined], ['example.reader', 'Installed in Visual Studio Code', undefined]]);
    expect(steps({ undone: 'all' }).map(([, , gone]) => gone)).toEqual(['Installed with npm', 'Installed in Visual Studio Code']);
    expect(steps({ undone: 'settings' }).map(([, , gone]) => gone)).toEqual([undefined, undefined]);
  });

  it('mark only what went back', () => {
    const gone = (more: Partial<SetupDone>) => setupSteps(setup({ settingsOf: ['Maple Chat', 'Fern'], ...more })).map((step) => step.gone);
    expect(gone({})).toEqual([undefined, undefined]);
    expect(gone({ undone: 'settings' })).toEqual(['Settings put in place', 'with its settings']);
    expect(gone({ undone: 'apps' })).toEqual([undefined, 'Installed']);
    expect(gone({ undone: 'all' })).toEqual(['Settings put in place', 'Installed, with its settings']);
    // Nobody wrote down which part went back.
    expect(gone({ undone: 'all', undoneAs: 'partly' })).toEqual([undefined, undefined]);
    // The settings of one app stayed, and then those of a file that no app is known for.
    expect(gone({ undone: 'settings', undoneLeft: ['Fern'] })).toEqual([undefined, 'with its settings']);
    expect(gone({ undone: 'all', undoneLeft: ['Maple Chat'] })).toEqual(['Settings put in place', 'Installed']);
    expect(gone({ undone: 'all', undoneLeft: ['b.conf'] })).toEqual([undefined, 'Installed']);
  });

  it('know a setup that changed nothing', () => {
    expect(changedNothing(setup({ installed: 0, apps: [], restored: false }))).toBe(true);
    expect([setup(), setup({ installed: 0, apps: [] }), setup({ installed: 0, apps: undefined, restored: undefined }), setup({ installed: 0, apps: [], restored: undefined })].map(changedNothing)).toEqual([false, false, false, false]);
  });

  it('have the short name of an app, also where the old computer had its version in the name', () => {
    const [app] = setup().apps!;
    const steps = setupSteps(setup({ apps: [{ ...app, name: 'Maple Chat 4.2.1 (x64 en-US)' }], settingsOf: ['Maple Chat 4.2.1 (x64 en-US)'] }));
    expect(steps.map(({ name, note }) => [name, note])).toEqual([['Maple Chat', 'Installed, with its settings']]);
  });
});
