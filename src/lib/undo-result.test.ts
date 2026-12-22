/**
 * Every live answer that an undo can get goes through `undoResult`. The test reads the sentences back into
 * claims, builds the claims that the raw fields allow by its own rule, and compares the two. A sentence
 * that it cannot read fails too, so a new one needs a rule here first.
 */
import { describe, expect, it } from 'vitest';
import type { EndstateError, EndstateRevertData, EndstateRollbackData, RestoreResult, RevertResultItem } from '../types';
import { NEW_RUN, OLD_RUN, UndoEngine, type Records, type UndoRun } from '../test/undo-engine';
import { asked, finishRestore, passRestore, previewRunFiles, undoRunFiles, type FilesUndo, type RevertResult, type RollbackResult } from './run-undo';
import { setupLeftover } from './undo-copy';
import { undoResult, type UndoAnswers } from './undo-result';

const COPY = '/state/backups/two';

/** An answer by hand, for the shapes that the stand-in engine lists with "=". */
function hand<T>(data: T | undefined, error?: Partial<EndstateError>) {
  return {
    success: !error, exitCode: error ? 1 : 0, stdout: '', stderr: '',
    envelope: { success: !error, data, error: error ? { code: 'FAILED', message: 'The engine stopped.', ...error } : null },
    ...(error ? { error: { kind: 'command_failed', message: 'exit 1' } } : {}),
  } as never;
}

/** Every combination of the given choices. */
const combine = <T extends object>(choices: { [K in keyof T]: T[K][] }): T[] =>
  (Object.keys(choices) as Array<keyof T>).reduce<T[]>((all, key) => all.flatMap((one) => choices[key].map((value) => ({ ...one, [key]: value }))), [{} as T]);

/** One of each kind of answer: the names and numbers in it do not make another kind, but zero, one and several do. */
function distinct<T>(answers: T[]): T[] {
  return [...new Map(answers.map((answer) => [JSON.stringify(answer), answer])).values()];
}

const FILES = ['/home/example/.config/a.json', '/home/example/.config/b.json'];
const IN_PLACE = '/home/example/.config/c.json';
const REPLACED = '/home/example/.config/e.json';
const DESKTOP = ['kconfig:kwinrc[Windows]FocusPolicy', 'kconfig:kdeglobals[General]accentColor'];

async function settingsAnswers() {
  const runs = combine<Pick<UndoRun, 'files' | 'inPlace' | 'replaced' | 'edited' | 'desktop' | 'waits'>>({
    files: [undefined, FILES.slice(0, 1), FILES], inPlace: [undefined, [IN_PLACE]], replaced: [undefined, [REPLACED]],
    edited: [undefined, ['kconfig:kwinrc[Windows]AutoRaise']], desktop: [undefined, DESKTOP], waits: [undefined, 'now', 'on write', 'interrupted'],
  }).filter((run) => run.desktop || !run.waits);
  const worlds = combine<{ records: Records; recovery: UndoEngine['recovery']; interrupted: string | undefined; older: UndoRun[]; skip: boolean }>({
    records: ['fine', 'interrupted', 'damaged', 'edited file', 'unnamed targets', 'stray file', 'unreadable'],
    recovery: [['puts back'], [], ['keeps'], ['puts back', 'keeps'], ['waits'], ['puts back', 'waits'], ['keeps', 'waits']],
    interrupted: [undefined, NEW_RUN], older: [[], [{ id: OLD_RUN, files: ['/home/example/.config/d.json'] }]], skip: [false, true],
  }).filter((world) => world.records === 'interrupted' || (world.recovery.length === 1 && world.recovery[0] === 'puts back' && !world.interrupted));
  const live: RevertResult[] = [];
  const parts: FilesUndo[] = [];
  for (const world of worlds) {
    for (const run of [null, ...runs]) {
      const engine = () => {
        const made = new UndoEngine([...(run ? [{ id: NEW_RUN, ...run }] : []), ...world.older.map((older) => ({ ...older }))]);
        return Object.assign(made, { records: world.records, recovery: world.recovery, interruptedRun: world.interrupted });
      };
      const only = engine();
      live.push(await asked(() => only.revert(false, world.skip)));
      // The same worlds through the functions that the screens call, for the answers that no live revert gives.
      for (const undo of [undoRunFiles, passRestore]) {
        const made = engine();
        const part = await undo((dryRun) => made.revert(dryRun, world.skip), NEW_RUN);
        if (part && !part.answer) parts.push(part);
      }
      // A preview, and what an undo of the apps alone takes over from it.
      const seen = engine();
      const preview: RevertResult = await asked(() => seen.revert(true, world.skip));
      for (const restored of [false, true]) parts.push(previewRunFiles(preview, NEW_RUN, restored));
    }
  }
  for (const failure of ['no answer', 'answer lost', 'empty answer'] as const) {
    const engine = new UndoEngine([{ id: NEW_RUN, files: FILES }]);
    engine.fails['revert live'] = failure;
    live.push(await asked(() => engine.revert(false)));
  }
  const changed = (count: number, status: string): RevertResultItem[] =>
    Array.from({ length: count }, (_, at) => ({ id: `${at}`, targetPath: `/home/example/.${at}`, type: 'revert', status, reason: null }));
  const data = (counts: Partial<EndstateRevertData>, results: RevertResultItem[]): EndstateRevertData =>
    ({ dryRun: false, revertedRestoreRunId: null, revertCount: 0, skipCount: 0, failCount: 0, backupLocation: null, results, ...counts });
  const edited = { code: 'RESTORE_FAILED', message: 'A target changed since the restore.' };
  live.push(
    hand(data({ revertCount: 2, backupLocation: COPY }, changed(2, 'reverted'))),
    hand(data({ keptCount: 1 }, changed(1, 'kept'))),
    hand(undefined, { ...edited, detail: { reason: 'target_changed_since_restore', cause: 'sha256 mismatch' } }),
    hand(undefined, { ...edited, detail: { reason: 'target_changed_since_restore', backupLocation: COPY } }),
    hand(undefined, { code: 'RESTORE_FAILED', message: 'permission denied', detail: { backupLocation: COPY }, remediation: 'Check the folder.' }),
    hand(undefined, { code: 'RESTORE_FAILED', message: 'permission denied. Endstate changed back: /home/example/.config/a.json.', detail: { backupLocation: COPY } }),
    // No engine sends this: a success always has failCount 0. The type allows it.
    hand(data({ revertCount: 1, failCount: 1 }, [...changed(1, 'reverted'), ...changed(1, 'failed')])),
    // No engine leaves the list out either. The counts are then all that the answer says.
    ...combine<Partial<EndstateRevertData>>({
      revertedRestoreRunId: [null, NEW_RUN], revertCount: [0, 1], skipCount: [0, 1], pendingCount: [undefined, 1], keptCount: [undefined, 2],
    }).map((counts) => hand<EndstateRevertData>(data(counts, undefined as never))),
  );
  // Engine 2.36.0 counts neither what waits nor what it kept, and has no entries for them.
  const older = live.filter((answer) => answer.success && answer.envelope.data.results?.every((item) => ['reverted', 'skip', 'failed'].includes(item.status)))
    .map((answer) => {
      const copy = structuredClone(answer);
      if (copy.success) for (const key of ['pendingCount', 'keptCount', 'outcome'] as const) delete copy.envelope.data[key];
      return copy;
    });
  return { live: distinct([...live, ...older]), older: distinct(older), parts: distinct(parts) };
}

async function appsAnswers() {
  const runs = combine<Pick<UndoRun, 'apps' | 'preferences' | 'preferenceEdited' | 'homeManager' | 'noAnchor'>>({
    apps: [undefined, [], ['org.example.One'], ['org.example.One', 'org.example.Two']], preferences: [undefined, true],
    preferenceEdited: [undefined, true], homeManager: [undefined, true], noAnchor: [undefined, true],
  });
  const worlds = combine<Pick<UndoEngine, 'records' | 'recovery' | 'stuck' | 'running' | 'stops' | 'namesOnlyWork'>>({
    records: ['fine', 'interrupted', 'damaged', 'edited file', 'unnamed targets', 'unreadable'], recovery: [['puts back'], [], ['keeps'], ['puts back', 'keeps']],
    stuck: [[], ['org.example.Two'], ['org.example.One', 'org.example.Two']], running: [false, true],
    stops: [undefined, 'preference', 'profile'], namesOnlyWork: [false, true],
  }).filter((world) => world.records === 'interrupted' || world.recovery[0] === 'puts back');
  const live: RollbackResult[] = [];
  const held: RollbackResult[] = [];
  for (const world of worlds) {
    for (const run of runs) {
      const engine = () => Object.assign(new UndoEngine([{ id: NEW_RUN, ...run }]), world);
      const [first, second] = [engine(), engine()];
      live.push(await asked(() => first.rollback(NEW_RUN, false)));
      held.push(await asked(() => second.rollback(NEW_RUN, true)));
    }
  }
  const lost = { code: 'INTERNAL_ERROR', message: 'The engine stopped before it changed anything.' };
  for (const failure of ['no answer', 'answer lost', 'empty answer', lost] as const) {
    const engine = new UndoEngine([{ id: NEW_RUN, apps: ['org.example.One'] }]);
    engine.fails['rollback live'] = failure;
    live.push(await asked(() => engine.rollback(NEW_RUN, false)));
  }
  const setting = (status: string, reason?: string) => ({ appId: 'example', moduleId: 'apps.example', id: 'theme', class: 'exact', status, reason });
  const one = { dryRun: false, removedRefs: ['org.example.One'], removedPackages: [{ id: 'one', ref: 'org.example.One' }] };
  const byHand: Array<[EndstateRollbackData, Partial<EndstateError>?]> = [
    [{ ...one, toNative: '4', newGeneration: 9 }],
    [one, { code: 'PROVENANCE_WRITE_FAILED', message: 'The record could not be saved.' }],
    [{ dryRun: false, removedRefs: [], toNative: '4' }, { code: 'PROVENANCE_WRITE_FAILED', message: 'The record could not be saved.' }],
    [{ dryRun: false, removedRefs: [], partial: true, toNative: '4', settings: [setting('reverted')] }, { code: 'INTERNAL_ERROR', message: 'The profile command stopped.' }],
    [{ ...one, partial: true, settings: [setting('skipped', 'setting_app_running'), setting('skipped', 'setting_app_missing')], warnings: [
      { code: 'setting_app_running', moduleId: 'apps.example', message: 'Example is running.' },
      { code: 'setting_app_missing', moduleId: 'apps.other', message: 'Other is not installed.' },
    ] }, { code: 'ROLLBACK_FAILED', message: 'Example is running.' }],
    [{ ...one, partial: true, failedRefs: ['org.example.Two'], newGeneration: 9 }],
    [{ ...one, newGeneration: 9, warning: 'The desktop still shows the old entry.' }],
    [{ dryRun: false, removedRefs: null, removedPackages: null, failedRefs: null, settings: null, warnings: null, newGeneration: 9 } as never],
    [{ ...one, removedPackages: null, newGeneration: 9 } as never],
  ];
  live.push(...byHand.map(([data, error]) => hand(data, error)));
  return { live: distinct(live), held: distinct(held) };
}

/** What the sentences say. One that is not here has to be the engine's own, word for word. */
const SENTENCES: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
  [/^Packages returned to their state before this setup$/, () => 'packages back'],
  [/^The other packages returned to their state before this setup$/, () => 'packages back, not all'],
  [/^Removed · (.+)$/, ([, ref]) => `app gone ${ref}`],
  [/^Failed to remove · (.+)$/, ([, ref]) => `app stays ${ref}`],
  [/^(\d+) app preferences? (?:was|were) put back\.$/, ([, n]) => `preference reverted ${n}`],
  [/^(\d+) app preferences? stays? as (?:it is|they are)\.$/, ([, n]) => `preference kept ${n}`],
  [/^(\d+) app preferences? (?:has|have) to wait\.$/, ([, n]) => `preference skipped ${n}`],
  [/^(\d+) app preferences? could not be put back\.$/, ([, n]) => `preference failed ${n}`],
  [/^Endstate marked this setup as undone, so that earlier ones can be undone\.$/, () => 'only recorded'],
  [/^No setting was put back\.$/, () => 'setting reverted 0'],
  [/^(\d+) settings? (?:was|were) put back\.$/, ([, n]) => `setting reverted ${n}`],
  [/^(\d+) settings? could not be put back\.$/, ([, n]) => `setting failed ${n}`],
  [/^(\d+) settings? (?:of (.+) )?(?:has|have) to wait$/, ([, n, owner]) => `setting pending ${n} of ${owner ?? 'nobody'}`],
  [/^(\d+) settings? stays? as you changed (?:it|them)$/, ([, n]) => `setting kept ${n}`],
  [/^(\d+) files? had nothing to put back\.$/, ([, n]) => `file skipped ${n}`],
  [/^Endstate does not say whether the setup changed (?:it|them)\.$/, () => 'no word on skipped'],
  [/^A settings file was edited after Endstate restored it\.$/, () => 'edited'],
  [/^This undo covers the settings of (.+)\.$/, ([, owner]) => `covers ${owner}`],
  [/^Endstate did not say that it undid the settings of (.+)\.$/, ([, owner]) => `no word on ${owner}`],
  [/^The interrupted restore is finished\.$/, () => 'restore finished'],
  [/^A copy of the files is in: (.+)$/, ([, path]) => `copy ${path}`],
  [/^Apps and app preferences were not undone\.$/, () => 'apps held'],
  [/^Restored settings and files were not undone\.$/, () => 'settings held'],
  [/^The undo of apps and app preferences did not finish\.$/, () => 'apps error'],
  [/^The undo of the restored settings and files did not finish\.$/, () => 'settings error'],
  [/^Endstate did not report what happened to apps and app preferences\.$/, () => 'apps no report'],
  [/^Endstate did not report what happened to the restored settings and files\.$/, () => 'settings no report'],
  [/^Files that this setup placed stay as they are\.$/, () => 'files stay'],
  [/^Other files that this setup placed may stay\.$/, () => 'files may stay'],
];

const claimOf = (text: string) => {
  for (const [sentence, claim] of SENTENCES) {
    const match = text.match(sentence);
    if (match) return claim(match);
  }
  return `engine: ${text}`;
};

/** The run that the undo is about, as its own result shows it. No undo answer repeats any of this. */
interface Run { homeManager: boolean; rows: RestoreResult[] }

const row = (target: string, status: RestoreResult['status'], backupCreated = false): RestoreResult =>
  ({ id: target, source: 'payload', target, status, backupCreated, targetExistedBefore: true });
const ROWS = [...[...FILES, ...DESKTOP].map((target) => row(target, 'restored', true)), row(IN_PLACE, 'skipped_up_to_date'), row(REPLACED, 'restored')];
const RUNS: Array<Run | undefined> = [
  // The screen has no result of the run.
  undefined,
  { homeManager: false, rows: ROWS },
  { homeManager: true, rows: ROWS },
  // It restored nothing.
  { homeManager: false, rows: [] },
  { homeManager: true, rows: [] },
  // Its rows do not settle the skipped files: one failed, and the other is not listed.
  { homeManager: false, rows: [row(IN_PLACE, 'failed')] },
];

/** What the fields allow. `names` stands for a screen that can name each setup. */
function rule({ apps, settings, runId }: UndoAnswers, run: Run | undefined, names: boolean) {
  const claims: string[] = [];
  let changed = false;
  let open = false;
  let failed = false;
  const both = !!apps && !!settings && settings.state !== 'none';
  const owner = (id: string) => (names ? `<${id}>` : id === runId ? 'this setup' : 'another setup');
  const count = (kind: string, status: string, n = 0) => { if (n) claims.push(`${kind} ${status} ${n}`); };

  if (apps) {
    const { answer, ran } = apps;
    const error = answer.success ? undefined : answer.envelope?.error;
    const message = answer.success ? undefined : error?.message ?? answer.error.message;
    const data = answer.envelope?.data;
    if (message !== undefined) claims.push(`engine: ${message}`);
    for (const warning of new Set(data?.warnings?.map((item) => item.message))) if (!message?.includes(warning)) claims.push(`engine: ${warning}`);
    if (!ran) {
      claims.push('apps held');
      open = true;
    } else {
      if (!answer.success && (both || !error)) claims.push(error ? 'apps error' : 'apps no report');
      failed = !answer.success;
      const gone = new Set([...data?.removedRefs ?? [], ...data?.removedPackages?.map((item) => item.ref) ?? []]);
      const stay = data?.failedRefs ?? `${error?.detail?.failed ?? ''}`.split(', ').filter(Boolean);
      gone.forEach((ref) => claims.push(`app gone ${ref}`));
      stay.forEach((ref) => claims.push(`app stays ${ref}`));
      const having = (status: string) => data?.settings?.filter((item) => item.status === status).length ?? 0;
      for (const status of ['reverted', 'kept', 'skipped', 'failed']) count('preference', status, having(status));
      // The package state counts only with a record of the switch, a success, or an error of that record alone.
      const switched = !!data?.toNative && (answer.success || data.newGeneration !== undefined || error?.code === 'PROVENANCE_WRITE_FAILED');
      if (switched) claims.push(stay.length ? 'packages back, not all' : 'packages back');
      const own = gone.size > 0 || switched || having('reverted') > 0;
      if (answer.success && !data?.partial && !own) claims.push('only recorded');
      if (data?.warning) claims.push(`engine: ${data.warning}`);
      const warns = (code: string) => !!data?.warnings?.some((item) => item.code === code);
      changed = own || warns('interrupted_restore_undone');
      open = !!data?.partial || stay.length > 0 || having('kept') + having('skipped') + having('failed') > 0 || warns('setting_conflict');
    }
  }

  const live = settings?.answer;
  const data = live?.success ? live.envelope.data : live ? undefined : settings?.data;
  const listed = data?.results ?? [];
  // Without a list, the counts are what the answer says, and they name no setup.
  const number = (status: string, counted = 0) => (data?.results ? listed.filter((item) => item.status === status).length : counted);
  const pending = listed.filter((item) => item.status === 'pending');
  const unlisted = pending.length ? 0 : number('pending', data?.pendingCount);
  const named = data?.revertedRestoreRunId;
  if (live?.success && data) {
    claims.push(`setting reverted ${data.revertCount}`);
    count('setting', 'failed', data.failCount);
    changed ||= data.revertCount > 0;
    open ||= data.failCount > 0;
    if (named && (names || (!!runId && named !== runId))) claims.push(`covers ${owner(named)}`);
    // The undo was asked for a run of which the answer says nothing. What waits without a name can be of that run.
    if (runId && named !== runId && !unlisted && !pending.some((item) => (item.restoreRunId ?? runId) === runId)) {
      claims.push(`no word on ${owner(runId)}`);
      open = true;
    }
    if (settings?.finishes && !pending.length && !unlisted && !data.failCount) claims.push('restore finished');
    if (data.backupLocation) claims.push(`copy ${data.backupLocation}`);
  } else if (live && !live.success) {
    const error = live.envelope?.error;
    failed = true;
    claims.push(`engine: ${error?.message ?? live.error.message}`);
    if (both || !error) claims.push(error ? 'settings error' : 'settings no report');
    if (error?.detail?.reason === 'target_changed_since_restore') claims.push('edited');
    if (error?.detail?.backupLocation) claims.push(`copy ${error.detail.backupLocation}`);
  } else if (settings?.refusal) {
    open = true;
    claims.push(`engine: ${settings.refusal.message}`);
    if (both) claims.push('settings held');
  }
  // An owner needs a name in the entry itself. The setup that the undo was asked for needs none, unless the answer is about another one.
  const aboutAnother = !!live && !!named && named !== runId;
  const owners = pending.map(({ restoreRunId }) =>
    (!restoreRunId || (restoreRunId === runId && !aboutAnother) || (!names && !runId) ? 'nobody' : owner(restoreRunId)));
  for (const name of new Set(owners)) claims.push(`setting pending ${owners.filter((other) => other === name).length} of ${name}`);
  if (unlisted) claims.push(`setting pending ${unlisted} of nobody`);
  count('setting', 'kept', number('kept', data?.keptCount));
  // What waits of another setup leaves nothing open of the one that was asked for.
  open ||= unlisted > 0 || number('kept', data?.keptCount) > 0 || pending.some((item) => !runId || (item.restoreRunId ?? runId) === runId);

  // The files that the run placed. Home Manager's stay after every undo.
  const restored = !!run?.rows.some(({ status }) => status === 'restored');
  const found = !!data && (listed.length > 0 || number('pending', data.pendingCount) + number('kept', data.keptCount) + number('skip', data.skipCount) > 0);
  let stay = !!run?.homeManager && changed;
  let mayStay = !run;
  if (!settings) stay ||= restored && changed;
  // Something was restored, and `revert` has nothing of it: the files went back before, or cannot.
  else if (settings.state === 'none' && !found && restored && !run?.homeManager) mayStay = open = true;
  // The one reason that the engine gives for a skipped file does not say whether the setup had changed it.
  if (live ? live.success : settings?.state === 'none') {
    count('file', 'skipped', number('skip', data?.skipCount));
    if (!runId || named === runId) {
      const skipped = listed.filter((item) => item.status === 'skip').map((item) => run?.rows.find(({ target }) => target === item.targetPath)?.status);
      if (skipped.includes('restored')) stay = open = true;
      if (skipped.some((status) => !status || status === 'failed') || (!listed.length && number('skip', data?.skipCount) > 0)) {
        claims.push('no word on skipped');
        open = true;
      }
    }
  }
  if (stay) claims.push('files stay');
  else if (mayStay && changed) claims.push('files may stay');
  open ||= failed || !!run?.homeManager || (!settings && restored);
  const title = changed && open ? 'Partly undone' : changed ? 'Undone' : failed ? 'Undo did not finish' : 'Nothing was undone';
  return { claims: claims.sort(), changed, open, title };
}

const seen = new Set<string>();

function check(asked: UndoAnswers, run?: Run) {
  const restored = run?.rows.filter(({ status }) => status === 'restored').length ?? 0;
  const answers: UndoAnswers = {
    ...asked, restoreItems: run?.rows,
    leftover: (undone) => setupLeftover(run && { homeManager: { activated: run.homeManager } }, restored, undone),
  };
  for (const names of [false, true]) {
    const result = undoResult({ ...answers, ...(names && { nameOf: (id: string) => `<${id}>` }) });
    const { claims, ...verdict } = rule(asked, run, names);
    const said = { claims: result.facts.map((fact) => claimOf(fact.text)).sort(), changed: result.changed, open: result.open, title: result.title };
    expect(said, JSON.stringify({ asked, run }, null, 1)).toEqual({ claims, ...verdict });
    seen.add(result.title);
    // Causes and next steps are the engine's words too, beside the entry or the error that they belong to.
    const notes = result.facts.flatMap((fact) => fact.notes ?? []).join('\n');
    const error = answers.settings?.answer && !answers.settings.answer.success ? answers.settings.answer.envelope?.error : undefined;
    if (error?.remediation) expect(notes).toContain(error.remediation);
    const results = answers.settings?.answer?.success ? answers.settings.answer.envelope.data.results ?? [] : [];
    for (const item of results.filter(({ status }) => status === 'pending')) expect(notes).toContain(`${item.reason} ${item.remediation}`);
  }
}

describe('undoResult', () => {
  it('says of every live answer of revert what its fields say, and no more', async () => {
    const { live, older, parts } = await settingsAnswers();
    for (const run of RUNS) {
      for (const answer of live) {
        check({ settings: { state: 'ran', answer }, runId: NEW_RUN }, run);
        check({ settings: { state: 'ran', answer }, runId: null }, run);
        check({ settings: { state: 'ran', answer, finishes: true }, runId: null }, run);
      }
      for (const settings of parts) check({ settings, runId: NEW_RUN }, run);
    }
    expect([...new Set(parts.map((part) => part.state))].sort()).toEqual(['held', 'none', 'ready']);

    // Each live row of the list in src/test/undo-engine.ts that the app can tell apart by a field.
    const rows: Record<string, (data: EndstateRevertData, has: (status: string) => number) => boolean> = {
      'no run, all counts 0': (data) => !data.revertedRestoreRunId && !data.results.length,
      'no run, reverted': (data, has) => !data.revertedRestoreRunId && data.revertCount > 0 && !has('kept') && !has('pending'),
      'no run, reverted, kept': (data, has) => !data.revertedRestoreRunId && data.revertCount > 0 && has('kept') > 0,
      'no run, 0 reverted, kept': (data, has) => !data.revertedRestoreRunId && !data.revertCount && has('kept') > 0,
      'no run, reverted, pending': (data, has) => !data.revertedRestoreRunId && data.revertCount > 0 && has('pending') > 0,
      'no run, pending': (data, has) => !data.revertedRestoreRunId && !data.revertCount && has('pending') > 0,
      'R, reverted': (data, has) => data.revertedRestoreRunId === NEW_RUN && data.revertCount === 2 && has('reverted') === data.results.length,
      'R, 0 reverted, skip': (data, has) => data.revertedRestoreRunId === NEW_RUN && !data.revertCount && has('skip') === data.results.length,
      'R, 0 reverted, kept': (data, has) => data.revertedRestoreRunId === NEW_RUN && !data.revertCount && has('kept') === data.results.length,
      'R, reverted, pending R': (data) => data.revertCount > 0 && data.results.some((item) => item.restoreRunId === data.revertedRestoreRunId),
      'R, 0 reverted, pending R': (data) => !data.revertCount && data.results.some((item) => item.restoreRunId === data.revertedRestoreRunId),
      'an older R, pending of a newer run': (data) => data.revertedRestoreRunId === OLD_RUN && data.results.some((item) => item.restoreRunId === NEW_RUN),
      'R, pending of an interrupted restore': (data) => data.revertedRestoreRunId === NEW_RUN && data.results.some((item) => !!item.restoreRunId && item.restoreRunId !== NEW_RUN),
    };
    const answers = live.flatMap((answer) => (answer.success && answer.envelope.data.results ? [answer.envelope.data] : []));
    for (const [row, fits] of Object.entries(rows)) {
      expect(answers.some((data) => fits(data, (status) => data.results.filter((item) => item.status === status).length)), row).toBe(true);
    }
    const reasons = new Set(live.flatMap((answer) => (answer.success ? [] : [answer.envelope?.error?.detail?.reason ?? answer.error.message])));
    expect([...reasons]).toEqual(expect.arrayContaining(['recovery_required', 'recovery_failed', 'target_changed_since_restore', 'Endstate stopped responding.', 'Endstate returned no result.']));
    expect(older.length).toBeGreaterThan(3);
    expect([...seen].sort()).toEqual(['Nothing was undone', 'Partly undone', 'Undo did not finish', 'Undone']);
  });

  it('says of every live answer of rollback what its fields say, and no more', async () => {
    const { live, held } = await appsAnswers();
    for (const answer of live) for (const run of RUNS) check({ apps: { answer, ran: true }, runId: NEW_RUN }, run);
    for (const answer of held) check({ apps: { answer, ran: false }, runId: NEW_RUN });
    const codes = new Set(live.map((answer) => (answer.success ? 'success' : answer.envelope?.error?.code ?? answer.error.message)));
    expect([...codes].sort()).toEqual([
      'Endstate returned no result.', 'Endstate stopped responding.', 'GENERATION_NOT_FOUND', 'INTERNAL_ERROR', 'PROVENANCE_WRITE_FAILED', 'ROLLBACK_FAILED', 'success',
    ]);
  });

  it('adds nothing when both commands answer', async () => {
    const [{ live: reverts, parts }, { live: rollbacks, held }] = [await settingsAnswers(), await appsAnswers()];
    const settings: FilesUndo[] = [...reverts.map((answer) => ({ state: 'ran' as const, answer })), ...parts];
    const apps = [...rollbacks.map((answer) => ({ answer, ran: true })), ...held.map((answer) => ({ answer, ran: false }))];
    // Each answer of one command meets several of the other, and all of them get a turn.
    const pairs = Math.max(settings.length, apps.length) * 7;
    for (let at = 0; at < pairs; at += 1) {
      const run = RUNS[(at + Math.floor(at / settings.length)) % RUNS.length];
      check({ settings: settings[at % settings.length], apps: apps[(at + Math.floor(at / apps.length)) % apps.length], runId: NEW_RUN }, run);
    }
  });

  it('claims no change and no owner for a failed revert that only copied files', async () => {
    const answer: RevertResult = hand(undefined, { code: 'RESTORE_FAILED', message: 'permission denied', detail: { backupLocation: COPY } });
    expect(undoResult({ settings: { state: 'ran', answer }, runId: null })).toMatchObject({
      title: 'Undo did not finish', changed: false, facts: [{ text: 'permission denied', error: true }, { text: `A copy of the files is in: ${COPY}` }],
    });
  });

  it.each<[string, Pick<UndoRun, 'inPlace' | 'replaced'>, boolean, string, string[]]>([
    ['the setup replaced without a copy', { replaced: [REPLACED] }, true, 'Partly undone', ['Files that this setup placed stay as they are.']],
    ['were in place already', { inPlace: [IN_PLACE] }, true, 'Undone', []],
    ['no result of the run tells apart', { inPlace: [IN_PLACE] }, false, 'Partly undone', ['Endstate does not say whether the setup changed it.']],
  ])('does not call files undone that %s', async (_which, skipped, known, title, facts) => {
    for (const files of [undefined, FILES]) {
      const engine = new UndoEngine([{ id: NEW_RUN, apps: ['org.example.One'], files, ...skipped }]);
      const restoreItems = known ? engine.restoreItems(NEW_RUN) : undefined;
      const preview: RevertResult = await engine.revert(true);
      const answer: RollbackResult = await engine.rollback(NEW_RUN, false);
      const settings = files ? await undoRunFiles((dryRun) => engine.revert(dryRun), NEW_RUN) : previewRunFiles(preview, NEW_RUN, true);
      const result = undoResult({ apps: { answer, ran: true }, settings, runId: NEW_RUN, restoreItems, leftover: (undone) => (undone ? 'nothing' : 'files') });
      expect(result.title).toBe(title);
      expect(result.facts.map((fact) => fact.text).sort()).toEqual(['Removed · org.example.One', '1 file had nothing to put back.', ...facts,
        ...(files ? ['2 settings were put back.', 'A copy of the files is in: /state/backups/one'] : [])].sort());
    }
  });

  it('sees that a file keeps what the setup wrote when only one of its two changes went back', () => {
    const changes = (status: string): RevertResultItem => ({ id: IN_PLACE, targetPath: IN_PLACE, type: 'revert', status, reason: null });
    const settings: FilesUndo = { state: 'ran', answer: hand<EndstateRevertData>({
      dryRun: false, revertedRestoreRunId: NEW_RUN, revertCount: 1, skipCount: 1, failCount: 0, backupLocation: null, results: [changes('reverted'), changes('skip')],
    }) };
    const title = (...rows: Array<RestoreResult['status']>) =>
      undoResult({ settings, runId: NEW_RUN, restoreItems: rows.map((status) => row(IN_PLACE, status)) }).title;
    expect(title('restored', 'restored')).toBe('Partly undone');
    expect(title('restored', 'skipped_up_to_date')).toBe('Undone');
  });

  it('calls no setting one of another setup when the undo named none', async () => {
    const engine = Object.assign(new UndoEngine([]), { records: 'interrupted', recovery: ['puts back', 'waits'] });
    const settings = await finishRestore((dryRun) => engine.revert(dryRun));
    const result = undoResult({ settings, runId: null });
    expect(result.title).toBe('Partly undone');
    expect(result.facts.map((fact) => fact.text)).toEqual(['1 setting was put back.', '1 setting has to wait']);
  });
});
