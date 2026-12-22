/**
 * The result of an undo is held against a small simulated computer (`src/test/undo-engine.ts`): it gives the
 * engine's answers, and it knows what is really on the computer before and after. No rule here repeats what
 * `undoResult` reads from an answer. The shapes that the simulated engine does not give follow by hand.
 */
import { describe, expect, it } from 'vitest';
import type { EndstateError, EndstateRevertData, EndstateRollbackData, RestoreResult, RevertResultItem } from '../types';
import { HOME_MANAGER, NEW_RUN, OLD_RUN, PACKAGES, PREFERENCE, UndoEngine, type UndoRun } from '../test/undo-engine';
import {
  asked, finishRestore, passRestore, previewRunFiles, rollbackCanRun, rollbackFoundNoRun, runChangedApps, undoRunFiles, type RollbackResult,
} from './run-undo';
import type { SetupRecord } from './setup-record';
import { lookAtOwnUndo, lookAtUndo, settingsResult, type UndoSources } from './undo-outlook';
import { undoResult, type UndoAnswers, type UndoResult } from './undo-result';

/** Every combination of the given choices. */
const combine = <T extends object>(choices: { [K in keyof T]: T[K][] }): T[] =>
  (Object.keys(choices) as Array<keyof T>).reduce<T[]>((all, key) => all.flatMap((one) => choices[key].map((value) => ({ ...one, ...(value !== undefined && { [key]: value }) }))), [{} as T]);

const file = (name: string) => [`/home/example/.config/${name}`];
const [EDITOR, VIEWER] = ['org.example.Editor', 'org.example.Viewer'];

/** The files of a setup: in every mix of placed, in place before, edited since, its copy damaged, and one that failed. */
const FILES = combine<Pick<UndoRun, 'files' | 'inPlace' | 'editedFiles' | 'replaced' | 'failed' | 'rolledBack'>>({
  files: [undefined, file('placed')], inPlace: [undefined, file('in-place')], editedFiles: [undefined, file('edited')],
  replaced: [undefined, file('no-copy')], failed: [undefined, file('half')],
}).flatMap((files) => (files.failed || files.files ? [files, { ...files, rolledBack: file('rolled-back') }] : [files]));
const SETTINGS: Record<string, Partial<UndoRun>> = {
  'no desktop setting': {},
  'a desktop setting': { desktop: ['kconfig:kwinrc[Windows]FocusPolicy'] },
  'a desktop setting that waits': { desktop: ['kconfig:kwinrc[Windows]FocusPolicy'], waits: 'now' },
  'a desktop setting that the desktop refuses at the write': { desktop: ['kconfig:kwinrc[Windows]FocusPolicy'], waits: 'on write' },
  'a desktop setting that the person changed since': { edited: ['kconfig:kwinrc[Windows]AutoRaise'] },
  'one that waits and one that the person changed since': { desktop: ['kconfig:kwinrc[Windows]FocusPolicy'], waits: 'now', edited: ['kconfig:kwinrc[Windows]AutoRaise'] },
};
/** stuck: a package that does not go. outside: somebody undid the apps in a terminal, which this app did not see. */
const APPS: Array<Partial<UndoRun> & { stuck?: string; outside?: boolean }> = [
  {}, { apps: [] }, { apps: [EDITOR, VIEWER] }, { apps: [EDITOR, VIEWER], stuck: VIEWER }, { apps: [EDITOR], preferences: true },
  { apps: [EDITOR], preferences: true, preferenceEdited: true }, { apps: [EDITOR], homeManager: true }, { homeManager: true }, { apps: [EDITOR], outside: true },
];
const OLDER: UndoRun = { id: OLD_RUN, apps: ['org.example.Writer'], files: file('older') };

interface Route { card?: boolean; own?: boolean; restarted?: boolean; windows?: boolean }
const ROUTES: Record<string, Route> = {
  "on the setup's own results": { card: true }, 'from "Undo settings" there': { own: true }, 'from the profile list': {}, 'after a restart': { restarted: true },
  'from "Undo settings" on Windows': { own: true, windows: true }, 'from the profile list on Windows': { windows: true },
};

const sourcesOf = (engine: UndoEngine, { windows }: Route): UndoSources => ({
  revert: (dryRun, skipPending) => asked(() => engine.revert(dryRun, skipPending)), canSkipPending: true,
  ...(!windows && { rollback: engine.rollback, generations: engine.generations }),
});

/** The undo that the screen of this route starts, from its preview to its answers. Null when it offers none. */
async function undoOnce(engine: UndoEngine, { card, own, windows }: Route, records: Record<string, SetupRecord>): Promise<UndoAnswers | null> {
  const sources = sourcesOf(engine, { windows });
  const { revert } = sources;
  const apps = (id: string, dryRun: boolean): Promise<RollbackResult> => asked(() => engine.rollback(id, dryRun));
  const look = card ? null : own ? await lookAtOwnUndo(sources, NEW_RUN) : await lookAtUndo(sources);
  const offer = look ? look.main ?? look.others.find((other) => other.offer)?.offer : {
    runId: NEW_RUN, rollback: await apps(NEW_RUN, true), revert: await revert(true), skipPending: false,
  };
  if (!offer?.runId) return null;
  const { runId, rollback, skipPending } = offer;
  const record = records[runId];
  const revertRun = (dryRun: boolean) => revert(dryRun, skipPending);
  if (!rollback) {
    const settings = await ('passes' in offer && offer.passes ? passRestore : undoRunFiles)(revertRun, runId);
    return { settings, runId };
  }
  const restored = card ? !!record?.restoreItems?.some((row) => row.status === 'restored') : !!offer.revert;
  const files = offer.revert ? previewRunFiles(offer.revert, runId, restored, rollback) : null;
  const ran = rollbackCanRun(rollback);
  if (!ran && files?.state !== 'ready') return null;
  const none = !!files && rollbackFoundNoRun(rollback) && !runChangedApps(record?.actions, record?.settings);
  const answer = ran ? await apps(runId, false) : rollback;
  return { apps: none ? null : { answer, ran }, settings: files?.state === 'ready' ? await undoRunFiles(revertRun, runId) : files, runId };
}

const plural = '(\\d+) (?:settings?|files?|app preferences?)';

/** Each sentence of a result, and what has to be so on the computer when a screen says it. */
interface Scene { before: UndoEngine['computer']; engine: UndoEngine; run: UndoRun; named?: UndoRun; record?: SetupRecord; answers: string; route: Route; settingsOnly: boolean; outside?: boolean }
type Truth = (scene: Scene, match: RegExpMatchArray) => boolean;
const isFile = (key: string) => key.startsWith('/') || key.startsWith('kconfig:');
const changedFiles = ({ before, engine }: Scene) => Object.keys(before).filter((key) => isFile(key) && before[key] !== engine.computer[key]);
const skipped = (run?: UndoRun) => [run?.inPlace, run?.replaced, run?.failed].flatMap((files) => files ?? []);
const filesNotBack = ({ engine, run }: Scene) => engine.notBack(run.id).filter((key) => isFile(key) || key === HOME_MANAGER);
const appsNotBack = ({ engine, run }: Scene) => engine.notBack(run.id).filter((key) => !isFile(key) && key !== HOME_MANAGER);
const appsThere = (scene: Scene) => appsNotBack(scene).filter((key) => key !== PREFERENCE);
const stillFrom = ({ engine }: Scene, run?: UndoRun) => (key: string) => engine.computer[key] === `from ${run?.id}`;
const SENTENCES: Array<[RegExp, Truth, 'open'?]> = [
  [/^Packages returned to their state before this setup$/, ({ before, engine }) => !!before[PACKAGES] && !engine.computer[PACKAGES]],
  [/^Removed · (.+)$/, ({ before, engine }, [, ref]) => !!before[ref] && !engine.computer[ref]],
  [/^Failed to remove · (.+)$/, ({ engine }, [, ref]) => !!engine.computer[ref], 'open'],
  [new RegExp(`^${plural} (?:was|were) put back\\.$`), (scene, [text, n]) => (text.includes('preference')
    ? scene.before[PREFERENCE] !== scene.engine.computer[PREFERENCE] : changedFiles(scene).length === Number(n))],
  [/^No setting was put back\.$/, (scene) => !changedFiles(scene).length],
  [/^1 app preference stays as it is\.$/, ({ engine }) => engine.computer[PREFERENCE] === 'edited', 'open'],
  [/^Endstate marked this setup as undone, so that earlier ones can be undone\.$/, (scene) => !!scene.engine.run(scene.run.id).appsUndone],
  [/^(\d+) files? had nothing to put back\.$/, (scene, [, n]) => skipped(scene.named).length === Number(n) && !changedFiles(scene).some((key) => skipped(scene.named).includes(key))],
  // What the setup itself said of a file settles the other ones.
  [/^Endstate does not say whether the setup changed (?:(\d+) of them|it|them)\.$/, ({ run, record }, [text, n]) => {
    const untold = (record ? run.failed : skipped(run))?.length ?? 0;
    return untold > 0 && (n ? untold === Number(n) && untold < skipped(run).length : untold === skipped(run).length && text.endsWith(untold > 1 ? 'them.' : 'it.'));
  }, 'open'],
  [/^Files that this setup placed stay as they are\.$/, (scene) => filesNotBack(scene).some(stillFrom(scene, scene.run)), 'open'],
  [/^Other files that this setup placed may stay\.$/, (scene) => filesNotBack(scene).length > 0, 'open'],
  [/^This app has no record of what the setup changed, so it cannot tell whether everything is back\.$/, ({ record }) => !record, 'open'],
  [/^(\d+) settings? (?:of .+ )?(?:has|have) to wait$/, (scene, [, n]) => {
    const waiting = scene.engine.runs.filter((run) => run.waits).flatMap((run) => run.desktop!.filter(stillFrom(scene, run)));
    return waiting.length === Number(n);
  }, 'open'],
  [/^(\d+) settings? stays? as you changed (?:it|them)$/, ({ engine, named, run }, [, n]) =>
    ((named ?? run).edited ?? []).filter((key) => engine.computer[key] === 'edited').length === Number(n), 'open'],
  // By this undo: what somebody undid in a terminal stays undone.
  [/^Apps and app preferences were not undone\.$/, (scene) => appsNotBack(scene).length > 0 || !!scene.outside, 'open'],
  [/^Apps and app preferences are not part of this undo\.$/, ({ settingsOnly }) => settingsOnly, 'open'],
  [/^The apps of this setup stay installed\.( To remove them, use Windows Settings\.)?$/, ({ engine, run, route }, [, windows]) =>
    (run.apps!.length ? run.apps! : [PACKAGES]).every((ref) => engine.computer[ref]) && !!windows === !!route.windows],
  [/^Restored settings and files were not undone\.$/, (scene) => !changedFiles(scene).length && filesNotBack(scene).length > 0, 'open'],
  [/^The undo of apps and app preferences did not finish\.$/, (scene) => appsNotBack(scene).length > 0, 'open'],
  [/^The undo of the restored settings and files did not finish\.$/, (scene) => filesNotBack(scene).length > 0, 'open'],
  [/^A settings file was edited after Endstate restored it\.$/, ({ engine, run }) => (engine.run(run.id).editedFiles ?? []).some((key) => engine.computer[key] === 'edited'), 'open'],
  [/^These settings cannot be undone right now\.$/, ({ engine, run }) => !!engine.run(run.id).waits, 'open'],
  [/^This undo covers the settings of (.+)\.$/, ({ named, run }) => named!.id !== run.id],
  [/^A copy of the files is in: (.+)$/, ({ answers }, [, path]) => answers.includes(path)],
];

function compare(result: UndoResult, scene: Scene) {
  const { before, engine, run, record, answers, settingsOnly } = scene;
  const about = JSON.stringify({ run, record: !!record, title: result.title, facts: result.facts.map((fact) => fact.text), before, now: engine.computer }, null, 1);
  const changed = JSON.stringify(before) !== JSON.stringify(engine.computer);
  const notBack = engine.notBack(run.id);
  if (result.title === 'Undone') expect(notBack, about).toEqual([]);
  if (result.title === 'Nothing was undone') expect(changed, about).toBe(false);
  // Every file, setting and preference is as it was before, and only apps of the setup are still there.
  const onlyApps = appsThere(scene).length > 0 && appsThere(scene).length === notBack.length;
  if (result.title === 'Settings undone') expect(onlyApps, about).toBe(true);
  expect(result.changed, about).toBe(changed);
  // And where this app saw it all, it does not doubt what is so.
  if (record && changed && !notBack.length && !scene.outside) expect(result.title, about).toBe('Undone');
  if (record && changed && onlyApps && settingsOnly) expect(result.title, about).toBe('Settings undone');
  let open = false;
  for (const { text, error } of result.facts) {
    const known = SENTENCES.find(([sentence]) => sentence.test(text));
    if (known) expect(known[1](scene, text.match(known[0])!), `${text}\n${about}`).toBe(true);
    else expect(answers, about).toContain(JSON.stringify(text).slice(1, -1));
    open ||= !!known?.[2] || !!error;
  }
  if (result.title === 'Partly undone') expect(open, `no sentence says why\n${about}`).toBe(true);
}

/** The person goes on until an undo does no more or none is offered, and then once does what the engine asked for. */
async function follow(engine: UndoEngine, route: Route, seen: Set<string>, outside?: boolean) {
  const { restarted, windows } = route;
  const records: Record<string, SetupRecord> = {};
  if (!restarted) for (const { id } of engine.runs) records[id] = engine.result(id);
  const setUp = structuredClone(engine.runs);
  let first = true;
  let helped = false;
  let last = '';
  for (let step = 0; step < 9; step += 1) {
    const before = { ...engine.computer };
    engine.said = '';
    const now = JSON.stringify([engine.runs, before]);
    const answers = now === last ? null : await undoOnce(engine, first ? route : { windows }, records);
    last = now;
    first = false;
    if (answers?.settings === null && !answers.apps) throw new Error('A screen offered what the engine then did not have.');
    if (!answers) {
      if (helped) return;
      last = '';
      helped = true;
      engine.stuck = [];
      for (const run of engine.runs) {
        run.waits = undefined;
        run.editedFiles?.forEach((key) => { engine.computer[key] = `from ${run.id}`; });
        if (run.editedFiles) Object.assign(run, { files: [...run.files ?? [], ...run.editedFiles], editedFiles: undefined });
      }
      continue;
    }
    const id = answers.runId!;
    const live = answers.settings?.answer ?? undefined;
    const named = live?.success ? live.envelope.data : answers.settings?.data;
    const settingsOnly = answers.apps === undefined;
    const known = { ...answers, record: records[id], onWindows: windows };
    const { result, next } = settingsOnly ? await settingsResult(sourcesOf(engine, route), 'this setup', known) : { result: undoResult(known), next: [] };
    compare(result, {
      before, engine, run: setUp.find((run) => run.id === id)!, named: setUp.find((run) => run.id === named?.revertedRestoreRunId), record: records[id], answers: engine.said, route, settingsOnly, outside,
    });
    // What is offered next can remove the apps that stay.
    for (const { offer } of next) expect(rollbackCanRun(offer!.rollback!) && offer!.runId === id && engine.notBack(id).length > 0).toBe(true);
    if (result.record) records[id] = result.record;
    seen.add(result.title);
  }
  throw new Error('The undo does not come to an end.');
}

describe('undoResult against a simulated computer', () => {
  const seen = new Set<string>();
  const cases = Object.keys(ROUTES).flatMap((route) => Object.keys(SETTINGS).flatMap((setting) => [false, true].map((older) => ({ route, setting, older }))));

  it.each(cases)('tells the truth $route: $setting, an older setup $older', async ({ route, setting, older }) => {
    for (const { stuck, outside, ...apps } of APPS) {
      // On Windows the app reads no history, so it cannot know what a terminal did.
      if (outside && ROUTES[route].windows) continue;
      for (const files of FILES) {
        const run: UndoRun = structuredClone({ id: NEW_RUN, ...apps, ...files, ...SETTINGS[setting] });
        const engine = new UndoEngine([run, ...(older ? [structuredClone(OLDER)] : [])]);
        if (stuck) engine.stuck = [stuck];
        if (outside) await engine.rollback(NEW_RUN, false);
        await follow(engine, ROUTES[route], seen, outside);
      }
    }
  });

  it('comes to every title', () => {
    expect([...seen].sort()).toEqual(['Nothing was undone', 'Partly undone', 'Settings undone', 'Undo did not finish', 'Undone']);
  });
});

/** An answer by hand, for the shapes that the table in the simulated engine lists with "=". */
function hand<T>(data: T | undefined, error?: Partial<EndstateError>) {
  return {
    success: !error, exitCode: error ? 1 : 0, stdout: '', stderr: '',
    envelope: { success: !error, data, error: error ? { code: 'FAILED', message: 'The engine stopped.', ...error } : null },
    ...(error ? { error: { kind: 'command_failed', message: 'exit 1' } } : {}),
  } as never;
}

describe('undoResult with an answer that the simulated engine does not give', () => {
  const [PLACED, COPY] = ['/home/example/.config/placed', '/state/backups/two'];
  const item = (status: string, targetPath = PLACED): RevertResultItem => ({ id: targetPath, targetPath, type: 'revert', status, reason: null });
  const row = (status: RestoreResult['status'], more: Partial<RestoreResult> = {}): RestoreResult =>
    ({ id: PLACED, source: 'payload', target: PLACED, status, backupCreated: true, targetExistedBefore: true, ...more });
  const app = (status: string, more = {}) => ({ id: 'editor', ref: EDITOR, status, ...more });
  const reverts = (data: Partial<EndstateRevertData>, error?: Partial<EndstateError>): UndoAnswers['settings'] => ({
    state: 'ran', answer: hand(error ? undefined : { dryRun: false, revertedRestoreRunId: NEW_RUN, revertCount: 0, skipCount: 0, failCount: 0, backupLocation: null, results: [], ...data }, error),
  });
  const rolls = (data: Partial<EndstateRollbackData>, error?: Partial<EndstateError>): UndoAnswers['apps'] => ({ ran: true, answer: hand({ dryRun: false, ...data }, error) });
  const setting = (status: string, reason?: string) => ({ appId: 'example', moduleId: 'apps.example', id: 'theme', class: 'exact', status, reason });

  const gone = { removedRefs: [EDITOR], removedPackages: [{ id: 'editor', ref: EDITOR }], newGeneration: 9 };
  const both: SetupRecord = { actions: [app('installed')], restoreItems: [row('restored')] };
  const [filesOnly, appsOnly]: SetupRecord[] = [{ ...both, actions: [app('present')] }, { ...both, restoreItems: [] }];
  const NO_RECORD = 'This app has no record of what the setup changed, so it cannot tell whether everything is back.';
  const edited = { code: 'RESTORE_FAILED', message: 'A target changed.', detail: { reason: 'target_changed_since_restore', backupLocation: COPY } };
  const twice = (...rows: Array<RestoreResult['status']>): SetupRecord => ({ ...filesOnly, restoreItems: rows.map((status) => row(status)) });

  it.each<[string, UndoAnswers, UndoResult['title'], string[]]>([
    ['a journal that names no run', { settings: reverts({ revertedRestoreRunId: null, revertCount: 2, backupLocation: COPY, results: [item('reverted'), item('reverted', '/home/example/.b')] }) },
      'Partly undone', ['2 settings were put back.', `A copy of the files is in: ${COPY}`, NO_RECORD]],
    ['another run than the one that was asked for', { settings: reverts({ revertedRestoreRunId: OLD_RUN, revertCount: 1, results: [item('reverted')] }), record: filesOnly },
      'Partly undone', ['This undo covers the settings of another setup.', 'Endstate did not say that it undid the settings of this setup.', '1 setting was put back.']],
    ['counts without a list', { settings: reverts({ revertCount: 1, skipCount: 1, pendingCount: 1, keptCount: 2, results: null as never }), record: filesOnly },
      'Partly undone', ['1 setting was put back.', '1 file had nothing to put back.', 'Endstate does not say whether the setup changed it.', '1 setting has to wait', '2 settings stay as you changed them']],
    ['a file edited since, after a copy', { apps: rolls(gone), settings: reverts({}, edited), record: both },
      'Partly undone', [`Removed · ${EDITOR}`, 'The undo of the restored settings and files did not finish.', 'A settings file was edited after Endstate restored it.', 'A target changed.', `A copy of the files is in: ${COPY}`]],
    ['a failure beside files that went back before', { apps: rolls(gone), settings: reverts({}, {}), record: { ...both, back: { apps: false, files: [PLACED] } } },
      'Partly undone', [`Removed · ${EDITOR}`, 'The undo of the restored settings and files did not finish.', 'The engine stopped.']],
    ['a failure that only copied files', { settings: reverts({}, { message: 'permission denied', detail: { backupLocation: COPY } }), record: filesOnly },
      'Undo did not finish', ['permission denied', `A copy of the files is in: ${COPY}`]],
    ['a failure that says in words what it changed back', { settings: reverts({}, { message: `permission denied. Endstate changed back: ${PLACED}.` }), record: filesOnly },
      'Undo did not finish', [`permission denied. Endstate changed back: ${PLACED}.`]],
    ['a file that the setup changed twice, first without a copy', { settings: reverts({ revertCount: 1, skipCount: 1, results: [item('reverted'), item('skip')] }), record: twice('restored', 'restored') },
      'Partly undone', ['1 setting was put back.', 'Files that this setup placed stay as they are.']],
    ['a file that the setup changed and then found in place', { settings: reverts({ revertCount: 1, skipCount: 1, results: [item('skip'), item('reverted')] }), record: twice('restored', 'skipped_up_to_date') },
      'Undone', ['1 setting was put back.']],
    ['a set of settings that may be half written', { apps: rolls(gone), record: { ...both, restoreItems: [row('failed', { captureId: 'set' })], configResolutions: [{ status: 'rollback_failed', captureId: 'set' }] } },
      'Partly undone', [`Removed · ${EDITOR}`, 'Other files that this setup placed may stay.']],
    ['a setup that had settings and does not list its files', { apps: rolls(gone), record: { actions: both.actions, configResolutions: [{ status: 'skipped', captureId: 'set' }] } },
      'Partly undone', [`Removed · ${EDITOR}`, 'Other files that this setup placed may stay.']],
    ['an app that is there after a failed install', { settings: reverts({ revertCount: 1, results: [item('reverted')] }), record: { ...both, actions: [app('failed', { addedOnFailure: true })] } },
      'Settings undone', ['1 setting was put back.', 'The apps of this setup stay installed.']],
    ['an undo of settings on Windows, beside an app that stays', { settings: reverts({ revertCount: 1, results: [item('reverted')] }), record: both, onWindows: true },
      'Settings undone', ['1 setting was put back.', 'The apps of this setup stay installed. To remove them, use Windows Settings.']],
    ['an undo of settings beside an app and a preference that stay', { settings: reverts({ revertCount: 1, results: [item('reverted')] }), record: { ...both, settings: [setting('applied')] }, onWindows: true },
      'Partly undone', ['1 setting was put back.', 'Apps and app preferences are not part of this undo.']],
    ['an undo of settings after an undo of the apps that lost its answer', { settings: reverts({ revertCount: 1, results: [item('reverted')] }), record: { ...both, back: { apps: false, appsTried: true, files: [] } } },
      'Partly undone', ['1 setting was put back.', 'Apps and app preferences are not part of this undo.']],
    ['an undo of settings whose answer names another setup, beside an app that stays', { settings: reverts({ revertedRestoreRunId: OLD_RUN, revertCount: 1, results: [item('reverted')] }), record: { ...both, restoreItems: [] } },
      'Partly undone', ['This undo covers the settings of another setup.', 'Endstate did not say that it undid the settings of this setup.', '1 setting was put back.', 'Apps and app preferences are not part of this undo.']],
    ['packages gone and not recorded', { apps: rolls({ ...gone, newGeneration: undefined }, { code: 'PROVENANCE_WRITE_FAILED', message: 'The record could not be saved.' }), record: appsOnly },
      'Partly undone', [`Removed · ${EDITOR}`, 'The record could not be saved.']],
    ['the package state switched and not recorded', { apps: rolls({ toNative: '4', removedRefs: [] }, { code: 'PROVENANCE_WRITE_FAILED', message: 'The record could not be saved.' }), record: appsOnly },
      'Partly undone', ['Packages returned to their state before this setup', 'The record could not be saved.']],
    ['a package state that it only planned', { apps: rolls({ toNative: '4', removedRefs: [], partial: true, settings: [setting('reverted')] }, { message: 'The profile command stopped.' }), record: appsOnly },
      'Partly undone', ['1 app preference was put back.', 'The profile command stopped.']],
    ['preferences that wait for several reasons', { apps: rolls({ ...gone, partial: true, settings: [setting('skipped', 'setting_app_running'), setting('skipped', 'setting_app_missing')], warnings: [
      { code: 'setting_app_running', message: 'Example is running.' }, { code: 'setting_app_missing', message: 'Other is not installed.' },
    ] }, { message: 'Example is running.' }), record: appsOnly },
      'Partly undone', [`Removed · ${EDITOR}`, '2 app preferences have to wait.', 'Example is running.', 'Other is not installed.']],
    ['some packages, as a success', { apps: rolls({ ...gone, partial: true, failedRefs: [VIEWER], warning: 'The desktop still shows the old entry.' }), record: appsOnly },
      'Partly undone', [`Removed · ${EDITOR}`, `Failed to remove · ${VIEWER}`, 'The desktop still shows the old entry.']],
    ['null for each list', { apps: rolls({ removedRefs: null, removedPackages: null, failedRefs: null, settings: null, warnings: null, newGeneration: 9 } as never), record: appsOnly },
      'Nothing was undone', ['Endstate marked this setup as undone, so that earlier ones can be undone.']],
  ])('says what it proves: %s', (_answer, answers, title, facts) => {
    const result = undoResult({ runId: answers.settings && !answers.record ? null : NEW_RUN, ...answers });
    expect(result.facts.map((fact) => fact.text)).toEqual(facts);
    expect(result.title).toBe(title);
  });

  it('calls no setting one of another setup when the undo named none', async () => {
    const engine = Object.assign(new UndoEngine([]), { records: 'interrupted', recovery: ['puts back', 'waits'] });
    const result = undoResult({ settings: await finishRestore((dryRun) => engine.revert(dryRun)), runId: null });
    expect(result.title).toBe('Partly undone');
    expect(result.facts.map((fact) => fact.text)).toEqual(['1 setting was put back.', '1 setting has to wait']);
  });

  it('remembers that an undo of the apps lost its answer, so a later undo of the settings does not say that they stay', () => {
    const lost = { success: false, error: { kind: 'command_failed', message: 'Endstate stopped responding.' } } as never;
    const { record } = undoResult({ apps: { answer: lost, ran: true }, settings: null, runId: NEW_RUN, record: both });
    const result = undoResult({ settings: reverts({ revertCount: 1, results: [item('reverted')] }), runId: NEW_RUN, record });
    expect(result.title).toBe('Partly undone');
    expect(result.record?.back?.appsTried).toBe(true);
  });
});
