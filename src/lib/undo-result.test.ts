/**
 * Every live answer that an undo can get goes through `undoResult`. The test reads the sentences back into
 * claims, builds the claims that the raw fields allow by its own rule, and compares the two. A sentence
 * that it cannot read fails too, so a new one needs a rule here first.
 */
import { isDeepStrictEqual } from 'node:util';
import { warningWords } from './engine-warnings';
import { describe, expect, it } from 'vitest';
import type { EndstateError, EndstateRevertData, EndstateRollbackData, RevertResultItem } from '../types';
import { CAME_ALONG, NEW_RUN, OLD_RUN, UndoEngine, type Records, type UndoRun } from '../test/undo-engine';
import { asked, finishRestore, passRestore, previewRunFiles, undoRunFiles, type FilesUndo, type RevertResult, type RollbackResult } from './run-undo';
import { undoNoteOf, undoResult, type UndoAnswers, type UndoResult } from './undo-result';

const COPY = '/state/backups/two';
/** What the engine adds to the reason of an entry that went back. */
const FOLDER = 'kept /home/example/.config because it holds other files';
const MOVED = 'what Endstate moved aside stays in /home/example/.a-stage, because Endstate cannot copy or delete all of it';
/** The words of this app for the sentence that the engine sends with every removal through a package manager. */
const PARTS_STAY = 'Some apps bring other parts along, and those can stay on this computer. Endstate keeps no list of them.';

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

/** Several tests read the same answers, and none changes them. */
function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= make());
}

const FILES = ['/home/example/.config/a.json', '/home/example/.config/b.json'];
const IN_PLACE = '/home/example/.config/c.json';
const DESKTOP = ['kconfig:kwinrc[Windows]FocusPolicy', 'kconfig:kdeglobals[General]accentColor'];

const settingsAnswers = once(async () => {
  const runs = combine<Pick<UndoRun, 'files' | 'inPlace' | 'edited' | 'editedFiles' | 'desktop' | 'waits'>>({
    files: [undefined, FILES.slice(0, 1), FILES], inPlace: [undefined, [IN_PLACE], [IN_PLACE, FILES[0]]],
    edited: [undefined, ['kconfig:kwinrc[Windows]AutoRaise']], editedFiles: [undefined, FILES], desktop: [undefined, DESKTOP], waits: [undefined, 'now', 'on write', 'interrupted'],
  }).filter((run) => (run.desktop || !run.waits) && (!run.editedFiles || Object.values(run).filter(Boolean).length === 1));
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
    ...[`restored from backup; ${FOLDER}`, `restored from backup; ${MOVED}`, `deleted created target; ${FOLDER}; ${MOVED}`, 'deleted created target']
      .map((reason) => hand(data({ revertedRestoreRunId: NEW_RUN, revertCount: 1 }, [{ ...changed(1, 'reverted')[0], reason }]))),
    // No engine has another state than those above. A later one can.
    hand(data({ revertedRestoreRunId: NEW_RUN, revertCount: 1 }, [...changed(1, 'reverted'), ...changed(3, 'a later state').slice(1)])),
    hand({
      ...data({ revertCount: 1, keptCount: 1 }, [...changed(1, 'reverted'), { ...changed(2, 'kept')[1], reason: 'The file became a link.', remediation: 'Its earlier content is in /state/backups/one.' }]),
      warnings: [{ code: 'restore_stopped_early', message: 'An earlier restore stopped before it finished: /home/example/.old can be unfinished.' }],
    }),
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
});

const appsAnswers = once(async () => {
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
    [{ ...one, partial: true, settings: [setting('skipped', 'app_running'), setting('skipped', 'setting_unavailable')], warnings: [
      { code: 'app_running', moduleId: 'apps.example', message: 'Example is running.' },
      { code: 'setting_unavailable', moduleId: 'apps.other', message: 'Other is not installed.' },
    ] }, { code: 'ROLLBACK_FAILED', message: 'Example is running.' }],
    [{ ...one, partial: true, failedRefs: ['org.example.Two'], newGeneration: 9 }],
    ...[CAME_ALONG, `Windows did not agree. ${CAME_ALONG}`, `${CAME_ALONG} The package manager itself stays.`, 'The desktop still shows the old entry.']
      .map((warning): [EndstateRollbackData] => [{ ...one, newGeneration: 9, warning }]),
    [{ ...one, newGeneration: 9, settings: [setting('reverted'), setting('a later state')] }],
    [{ dryRun: false, removedRefs: null, removedPackages: null, failedRefs: null, settings: null, warnings: null, newGeneration: 9 } as never],
    [{ ...one, removedPackages: null, newGeneration: 9 } as never],
  ];
  live.push(...byHand.map(([data, error]) => hand(data, error)));
  return { live: distinct(live), held: distinct(held) };
});

/** What the sentences say. One that is not here has to be the engine's own, or the words of a warning. */
const SENTENCES: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
  [/^Packages returned to their state before this setup$/, () => 'packages back'],
  [/^The other packages returned to their state before this setup$/, () => 'packages back, not all'],
  [/^(\d+) apps?$/, ([, n]) => `apps gone ${n}`],
  [/^(\d+) app preferences? (?:was|were) put back\.$/, ([, n]) => `preference reverted ${n}`],
  [/^(\d+) app preferences? stays? as (?:it is|they are)\.$/, ([, n]) => `preference kept ${n}`],
  [/^(\d+) app preferences? (?:has|have) to wait\.$/, ([, n]) => `preference skipped ${n}`],
  [/^(\d+) app preferences? could not be put back\.$/, ([, n]) => `preference failed ${n}`],
  [/^(\d+) app preferences? may not have gone back\.$/, ([, n]) => `preference unclear ${n}`],
  [/^(\d+) settings? may not have gone back$/, ([, n]) => `setting unclear ${n}`],
  [new RegExp(`^${PARTS_STAY}$`), () => 'parts can stay'],
  [/^Endstate marked this setup as undone, so that earlier ones can be undone\.$/, () => 'only recorded'],
  [/^No setting was put back\.$/, () => 'setting reverted 0'],
  [/^(\d+) settings?$/, ([, n]) => `setting reverted ${n}`],
  [/^(\d+) settings? could not be put back\.$/, ([, n]) => `setting failed ${n}`],
  [/^(\d+) settings? (?:of (.+) )?(?:has|have) to wait$/, ([, n, owner]) => `setting pending ${n} of ${owner ?? 'nobody'}`],
  [/^(\d+) settings? stays? as (?:it is|they are)$/, ([, n]) => `setting kept ${n}`],
  [/^(\d+) settings? (?:was|were) left as (?:it is|they are)\.$/, ([, n]) => `left, without a name ${n}`],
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
  [/^Files that Home Manager placed stay as they are\.$/, () => 'Home Manager files stay'],
  [/^What the one-time setup put on this computer stays\.$/, () => 'one-time setup stays'],
  [/^If the setup also put back settings or files, they are not part of this undo\.$/, () => 'no settings'],
  [/^This undo does not cover apps or app preferences\. To remove an app, use Windows Settings\.$/, () => 'no apps, Windows'],
  [/^This undo does not cover apps or app preferences\. Undo changes on the page with your saves shows what else can be undone\.$/, () => 'no apps, list'],
];

const claimOf = (text: string) => {
  for (const [sentence, claim] of SENTENCES) {
    const match = text.match(sentence);
    if (match) return claim(match);
  }
  return `engine: ${text}`;
};

/** What the fields allow. */
function rule({ apps, settings, runId, homeManager, oneTimeSetup, onWindows, nameOf }: UndoAnswers) {
  const claims: string[] = [];
  let changed = false;
  let partly = false;
  // What stays, and no undo takes it back. The rest went back.
  let stays = false;
  let failed = false;
  const both = !!apps && !!settings && settings.state !== 'none';
  const owner = (id: string) => nameOf?.(id) ?? (id === runId ? 'this setup' : 'another setup');
  const count = (kind: string, status: string, n = 0) => { if (n) claims.push(`${kind} ${status} ${n}`); };

  if (apps) {
    const { answer, ran } = apps;
    const error = answer.success ? undefined : answer.envelope?.error;
    const message = answer.success ? undefined : error?.message ?? answer.error.message;
    const data = answer.envelope?.data;
    if (message !== undefined) claims.push(`engine: ${message}`);
    for (const words of new Set(data?.warnings?.filter((item) => !message?.includes(item.message)).map((item) => warningWords(item)))) claims.push(`engine: ${words}`);
    if (!ran) {
      claims.push('apps held');
      partly = true;
    } else {
      if (!answer.success && (both || !error)) claims.push(error ? 'apps error' : 'apps no report');
      failed = !answer.success;
      const gone = new Set([...data?.removedRefs ?? [], ...data?.removedPackages?.map((item) => item.ref) ?? []]);
      const stay = data?.failedRefs ?? `${error?.detail?.failed ?? ''}`.split(', ').filter(Boolean);
      if (gone.size > 0) claims.push(`apps gone ${gone.size}`);
      gone.forEach((ref) => claims.push(`app gone ${ref}`));
      stay.forEach((ref) => claims.push(`app stays ${ref}`));
      const having = (status: string) => data?.settings?.filter((item) => item.status === status).length ?? 0;
      const known = ['reverted', 'kept', 'skipped', 'failed'];
      for (const status of known) count('preference', status, having(status));
      count('preference', 'unclear', data?.settings?.filter((item) => !known.includes(item.status)).length);
      // The package state counts only with a record of the switch, a success, or an error of that record alone.
      const switched = !!data?.toNative && (answer.success || data.newGeneration !== undefined || error?.code === 'PROVENANCE_WRITE_FAILED');
      if (switched) claims.push(stay.length ? 'packages back, not all' : 'packages back');
      const own = gone.size > 0 || switched || having('reverted') > 0;
      if (answer.success && !data?.partial && !own) claims.push('only recorded');
      if (data?.warning) claims.push(data.warning === CAME_ALONG ? 'parts can stay' : `engine: ${data.warning}`);
      stays = data?.warning === CAME_ALONG;
      const warns = (code: string) => !!data?.warnings?.some((item) => item.code === code);
      changed = own || warns('interrupted_restore_undone');
      // The full title needs a word for "nothing is left" on every entry. Any other word, also one of a later engine, takes it away.
      partly = !!data?.partial || (!!data?.warning && !stays) || stay.length > 0 || having('reverted') !== (data?.settings?.length ?? 0)
        || !!data?.warnings?.some(({ code }) => !['interrupted_restore_undone', 'user_bin_not_on_path', 'profile_path_conflict'].includes(code));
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
    if (named && (nameOf || (!!runId && named !== runId))) claims.push(`covers ${owner(named)}`);
    // The undo was asked for a run of which the answer says nothing. What waits without a name can be of that run.
    if (runId && named !== runId && !unlisted && !pending.some((item) => (item.restoreRunId ?? runId) === runId)) claims.push(`no word on ${owner(runId)}`);
    partly ||= data.failCount > 0 || (!!runId && named !== runId);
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
    partly = true;
    claims.push(claimOf(settings.refusal.message));
    if (both) claims.push('settings held');
  }
  // An owner needs a name in the entry itself. The setup that the undo was asked for needs none, unless the answer is about another one.
  const aboutAnother = !!live && !!named && named !== runId;
  const owners = pending.map(({ restoreRunId }) =>
    (!restoreRunId || (restoreRunId === runId && !aboutAnother) || (!nameOf && !runId) ? 'nobody' : owner(restoreRunId)));
  for (const name of new Set(owners)) claims.push(`setting pending ${owners.filter((other) => other === name).length} of ${name}`);
  if (unlisted) claims.push(`setting pending ${unlisted} of nobody`);
  count('setting', 'kept', number('kept', data?.keptCount));
  if (live?.success) {
    count('setting', 'unclear', listed.filter((item) => !['reverted', 'skip', 'kept', 'pending', 'failed'].includes(item.status)).length);
    // The engine puts it after what it did with the entry.
    for (const { reason, targetPath } of listed.filter((item) => item.status === 'reverted')) {
      for (const what of (reason ?? '').split('; ').slice(1)) {
        claims.push(`engine: “${targetPath.split('/').pop()}”: ${what}`);
        stays = true;
        partly ||= !what.startsWith('kept ');
      }
    }
  }
  new Set(data?.warnings?.map((warning) => warningWords(warning))).forEach((words) => claims.push(claimOf(words)));
  // What waits of another setup leaves nothing open of the one that was asked for.
  const goneBack = (item: RevertResultItem) => ['reverted', 'skip'].includes(item.status);
  partly ||= unlisted > 0 || number('kept', data?.keptCount) > 0 || !!data?.warnings?.length || listed.some((item) => !goneBack(item) && (!runId || (item.restoreRunId ?? runId) === runId));
  // The engine gives one reason for each entry that it skipped, so all that is known is that it left it.
  if (live ? live.success : settings?.state === 'none') {
    const back = listed.filter((item) => item.status === 'reverted').map((item) => item.targetPath);
    const left = listed.filter((item) => item.status === 'skip' && !back.includes(item.targetPath)).map((item) => item.targetPath);
    new Set(left.map((path) => path.split(/[\\/\]]/).pop())).forEach((name) => claims.push(`left ${name}`));
    if (!data?.results) count('left,', 'without a name', data?.skipCount);
  }
  if (homeManager && changed) claims.push('Home Manager files stay');
  if (oneTimeSetup && changed) claims.push('one-time setup stays');
  if (apps?.ran && !settings && changed) claims.push('no settings');
  if (!apps) claims.push(onWindows ? 'no apps, Windows' : 'no apps, list');
  const title = failed ? 'Undo ran into a problem' : !changed ? 'Nothing was undone' : partly || homeManager ? 'Partly undone' : !apps ? 'The settings are back' : !settings || stays || oneTimeSetup ? 'The apps are back to how they were' : 'Back to how it was';
  return { claims: claims.sort(), changed, title };
}

const seen = new Set<string>();

/** Each answer meets a screen that names no other setup, one that does, a run with Home Manager, one with a one-time setup, and Windows. */
const SCREENS: Array<Partial<UndoAnswers>> = [{}, { nameOf: (id) => `<${id}>`, homeManager: true }, { oneTimeSetup: true }, { onWindows: true }];

/** The engine's advice up to the sentence with an option for a terminal, which no window has. */
const forWindow = (remediation: string | null | undefined): string => (remediation ?? '').split(/ (?=[^.]* --[a-z])/)[0];

function check(asked: UndoAnswers) {
  for (const screen of SCREENS) {
    const answers = { ...asked, ...screen };
    const result = undoResult(answers);
    const [got, expected] = [{ claims: [...result.facts.map((fact) => (fact.app ? `app stays ${fact.app}` : fact.notes?.[0] === 'Left as it is' ? `left ${fact.text}` : claimOf(fact.text))), ...result.removed.map(({ ref }) => `app gone ${ref}`)].sort(), changed: result.changed, title: result.title }, rule(answers)];
    // The text for a failure costs more than the comparison, and there are thousands of them.
    if (!isDeepStrictEqual(got, expected)) expect(got, JSON.stringify(asked, null, 1)).toEqual(expected);
    seen.add(result.title);
    // Causes and next steps are the engine's words too, beside the entry or the error that they belong to.
    const notes = result.facts.flatMap((fact) => fact.notes ?? []).join('\n');
    const live = asked.settings?.answer;
    const error = live && !live.success ? live.envelope?.error : undefined;
    if (error?.remediation) expect(notes).toContain(forWindow(error.remediation));
    const results = live?.success ? live.envelope.data.results ?? [] : [];
    for (const item of results.filter(({ status }) => status === 'pending')) expect(notes).toContain(`${item.reason} ${forWindow(item.remediation)}`);
    expect(notes).not.toMatch(/ --[a-z]/);
  }
}

describe('undoResult', () => {
  it('says of every live answer of revert what its fields say, and no more', async () => {
    const { live, older, parts } = await settingsAnswers();
    for (const answer of live) {
      check({ settings: { state: 'ran', answer }, runId: NEW_RUN });
      check({ settings: { state: 'ran', answer }, runId: null });
      check({ settings: { state: 'ran', answer, finishes: true }, runId: null });
    }
    for (const settings of parts) check({ settings, runId: NEW_RUN });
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
    expect([...seen].sort()).toEqual(['Nothing was undone', 'Partly undone', 'The settings are back', 'Undo ran into a problem']);
  });

  it('says of every live answer of rollback what its fields say, and no more', async () => {
    const { live, held } = await appsAnswers();
    for (const answer of live) check({ apps: { answer, ran: true }, runId: NEW_RUN });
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
      check({ settings: settings[at % settings.length], apps: apps[(at + Math.floor(at / apps.length)) % apps.length], runId: NEW_RUN });
    }
  });

  const item = (status: string, targetPath = IN_PLACE): RevertResultItem => ({ id: targetPath, targetPath, type: 'revert', status, reason: null });
  const reverts = (data: Partial<EndstateRevertData>, error?: Partial<EndstateError>): FilesUndo => ({
    state: 'ran', answer: hand(error ? undefined : { dryRun: false, revertedRestoreRunId: NEW_RUN, revertCount: 0, skipCount: 0, failCount: 0, backupLocation: null, results: [], ...data }, error),
  });
  const rolls = (data: Partial<EndstateRollbackData>, error?: Partial<EndstateError>) => ({ ran: true, answer: hand<EndstateRollbackData>({ dryRun: false, removedRefs: [], ...data }, error) as RollbackResult });
  const NO_APPS = 'This undo does not cover apps or app preferences. Undo changes on the page with your saves shows what else can be undone.';

  const NO_SETTINGS = 'If the setup also put back settings or files, they are not part of this undo.';

  it.each<[string, UndoAnswers, UndoResult['title'], string[]]>([
    ['a file and a registry value that the engine left', { settings: reverts({ revertCount: 1, skipCount: 2, results: [item('reverted'), item('skip', 'C:\\Example\\theme.json'), item('skip', 'HKCU\\Software\\Example\\Accent')] }) },
      'The settings are back', ['1 setting', 'theme.json: Left as it is', 'Accent: Left as it is', NO_APPS]],
    ['files that the setup never wrote', { settings: reverts({ revertCount: 1, skipCount: 2, results: [item('reverted'), { ...item('skip', 'C:\\Example\\theme.json'), app: 'Cedar', unwritten: true }, item('skip', 'C:\\Example\\keys.json')] }) },
      'The settings are back', ['1 setting', 'keys.json: Left as it is', NO_APPS]],
    ['a file that the setup changed twice, of which one change went back', { settings: reverts({ revertCount: 1, skipCount: 1, results: [item('reverted'), item('skip')] }) },
      'The settings are back', ['1 setting', NO_APPS]],
    ['an undo of the apps, and settings that it only looked at', { apps: rolls({ removedRefs: ['org.example.One'], newGeneration: 9 }), settings: { state: 'none', data: { dryRun: true, revertedRestoreRunId: NEW_RUN, revertCount: 0, skipCount: 1, failCount: 0, backupLocation: null, results: [item('skip')] } } },
      'Back to how it was', ['1 app', 'c.json: Left as it is']],
    ['another run than the one that was asked for', { settings: reverts({ revertedRestoreRunId: OLD_RUN, revertCount: 1, results: [item('reverted')] }) },
      'Partly undone', ['This undo covers the settings of another setup.', 'Endstate did not say that it undid the settings of this setup.', '1 setting', NO_APPS]],
    ['a journal that names no run, when none was asked for', { runId: null, settings: reverts({ revertedRestoreRunId: null, revertCount: 1, results: [item('reverted')] }) },
      'The settings are back', ['1 setting', NO_APPS]],
    ['a failure that only copied files', { settings: reverts({}, { message: 'permission denied', detail: { backupLocation: COPY } }) },
      'Undo ran into a problem', ['permission denied', `A copy of the files is in: ${COPY}`, NO_APPS]],
    ['packages gone and not recorded', { apps: rolls({ removedRefs: ['org.example.One'] }, { code: 'PROVENANCE_WRITE_FAILED', message: 'The record could not be saved.' }) },
      'Undo ran into a problem', ['1 app', 'The record could not be saved.', NO_SETTINGS]],
    ['nothing but the mark on the setup', { apps: rolls({ newGeneration: 9 }) },
      'Nothing was undone', ['Endstate marked this setup as undone, so that earlier ones can be undone.']],
  ])('states what the undo did: %s', (_answer, answers, title, facts) => {
    const result = undoResult({ runId: NEW_RUN, ...answers });
    expect(result.facts.map(({ text, notes }) => (notes?.[0] === 'Left as it is' ? `${text}: ${notes.join(', ')}` : text))).toEqual(facts);
    expect(result.title).toBe(title);
  });

  it('says once for each app that the undo left its settings, and shows no path that only a program can use', () => {
    const of = (app: string, status: string, file: string) => ({ ...item(status, `\\\\?\\C:\\Example\\${file}`), app });
    const result = undoResult({ runId: NEW_RUN, settings: reverts({
      revertCount: 1, skipCount: 4, backupLocation: '\\\\?\\C:\\Example\\copies',
      results: [of('Cedar Notes', 'skip', 'a.xml'), of('Cedar Notes', 'skip', 'b.xml'), of('Fern Mail', 'reverted', 'c.ini'), of('Fern Mail', 'skip', 'd.ini'), item('skip', '\\\\?\\C:\\Example\\e.ini')],
    }) });
    const { facts } = result;
    expect(facts.filter(({ notes }) => / as (it is|they are)$/.test(notes?.[0] ?? '')).map(({ text, notes }) => [text, ...notes!])).toEqual([
      ['Cedar Notes', 'Left as it is'], ['Fern Mail', 'Its other settings stay as they are'], ['e.ini', 'Left as it is'],
    ]);
    expect(facts.map(({ text }) => text)).toContain('A copy of the files is in: C:\\Example\\copies');
    // The history needs them, to strike only what went back.
    expect(undoNoteOf(result)).toEqual({ undone: 'settings', left: ['Cedar Notes', 'Fern Mail', 'e.ini'] });
  });

  const preference = (status: string) => ({ appId: 'example', moduleId: 'apps.example', id: 'theme', class: 'exact', status }) as never;
  const gone = { removedRefs: ['org.example.One'], newGeneration: 9 };
  const back = (reason: string | null = null, status = 'reverted') => reverts({ revertCount: 1, results: [{ ...item('reverted', FILES[0]), reason }, ...(status === 'reverted' ? [] : [item(status, FILES[1])])] });
  const warned = (code: string) => ({ warnings: [{ code, message: 'The engine warns.' }] });
  it.each<[string, UndoAnswers, UndoResult['title']]>([
    ['every entry went back', { apps: rolls({ ...gone, settings: [preference('reverted')] }), settings: reverts({ revertCount: 1, results: [item('reverted'), item('skip', FILES[0])] }) }, 'Back to how it was'],
    ...['interrupted_restore_undone', 'user_bin_not_on_path', 'profile_path_conflict'].map((code): [string, UndoAnswers, UndoResult['title']] => [`a warning that speaks of nothing left (${code})`, { apps: rolls({ ...gone, ...warned(code) }), settings: { state: 'none' } }, 'Back to how it was']),
    ...['kept', 'skipped', 'failed', 'planned', 'rolled_back', 'a word of a later engine'].map((status): [string, UndoAnswers, UndoResult['title']] => [`an app preference that is ${status}`, { apps: rolls({ ...gone, settings: [preference('reverted'), preference(status)] }) }, 'Partly undone']),
    ...['packages_kept', 'package_left', 'app_running', 'setting_conflict', 'setting_write_failed', 'recovery_required', 'restore_stopped_early', 'profile_path_unavailable', 'a code of a later engine']
      .map((code): [string, UndoAnswers, UndoResult['title']] => [`a warning of the rollback (${code})`, { apps: rolls({ ...gone, ...warned(code) }) }, 'Partly undone']),
    ...['kept', 'pending', 'failed', 'planned', 'rolled_back', 'a word of a later engine'].map((status): [string, UndoAnswers, UndoResult['title']] => [`a restored setting that is ${status}`, { apps: rolls(gone), settings: reverts({ revertCount: 1, results: [item('reverted'), item(status, FILES[0])] }) }, 'Partly undone']),
    ['a warning of the revert', { settings: reverts({ revertCount: 1, results: [item('reverted')], ...warned('restore_stopped_early') }) }, 'Partly undone'],
    ['settings that nothing tells of', { apps: rolls(gone) }, 'The apps are back to how they were'],
    ['an entry of another setup that waits', { apps: rolls(gone), settings: reverts({ revertCount: 1, results: [item('reverted'), { ...item('pending', FILES[0]), restoreRunId: OLD_RUN }] }) }, 'Back to how it was'],
  ])('has the full title only when nothing of the run is left: %s', (_left, answers, title) => {
    expect(undoResult({ runId: NEW_RUN, ...answers }).title).toBe(title);
  });

  it.each<[string, UndoAnswers, UndoResult['title'], string]>([
    ['the constant, after an undo of apps and settings', { apps: rolls({ ...gone, warning: CAME_ALONG }), settings: back() }, 'The apps are back to how they were', PARTS_STAY],
    ['the constant, after an undo of apps alone', { apps: rolls({ ...gone, warning: CAME_ALONG }), settings: { state: 'none' } }, 'The apps are back to how they were', PARTS_STAY],
    ['the constant with a sentence before it', { apps: rolls({ ...gone, warning: `Windows did not agree. ${CAME_ALONG}` }), settings: back() }, 'Partly undone', `Windows did not agree. ${CAME_ALONG}`],
    ['the constant with a sentence after it', { apps: rolls({ ...gone, warning: `${CAME_ALONG} The package manager itself stays.` }), settings: back() }, 'Partly undone', `${CAME_ALONG} The package manager itself stays.`],
    ['a text that this app does not know', { apps: rolls({ ...gone, warning: 'The desktop still shows the old entry.' }), settings: back() }, 'Partly undone', 'The desktop still shows the old entry.'],
    ['the constant, when an app stays', { apps: rolls({ ...gone, warning: CAME_ALONG, failedRefs: ['org.example.Two'], partial: true }), settings: back() }, 'Partly undone', PARTS_STAY],
  ])('says what the field `warning` of the engine says, and the title counts it: %s', (_text, answers, title, line) => {
    const result = undoResult({ runId: NEW_RUN, ...answers });
    expect(result.title).toBe(title);
    expect(result.facts.map(({ text }) => text)).toContain(line);
  });

  it.each<[string, UndoAnswers, UndoResult['title'], string]>([
    ['a folder with other files, after an undo of settings', { settings: back(`restored from backup; ${FOLDER}`) }, 'The settings are back', `“a.json”: ${FOLDER}`],
    ['a folder with other files, of a setup without apps', { apps: null, settings: back(`restored from backup; ${FOLDER}`) }, 'The settings are back', `“a.json”: ${FOLDER}`],
    ['a folder with other files, after an undo of apps and settings', { apps: rolls(gone), settings: back(`restored from backup; ${FOLDER}`) }, 'The apps are back to how they were', `“a.json”: ${FOLDER}`],
    ['what Endstate moved aside', { settings: back(`restored from backup; ${MOVED}`) }, 'Partly undone', `“a.json”: ${MOVED}`],
    ['a setting with a state that this app does not know', { apps: rolls(gone), settings: back(null, 'a later state') }, 'Partly undone', '1 setting may not have gone back'],
    ['an app preference with a state that this app does not know', { apps: rolls({ ...gone, settings: [preference('a later state')] }), settings: back() }, 'Partly undone', '1 app preference may not have gone back.'],
  ])('says in a line what is left: %s', (_left, answers, title, line) => {
    const result = undoResult({ runId: NEW_RUN, ...answers });
    expect(result.title).toBe(title);
    expect(result.facts.map(({ text }) => text)).toContain(line);
  });

  it('closes a successful rollback that leaves an app, including when nothing was removed', () => {
    const message = 'Endstate left Editor installed because you may have installed it yourself.';
    const warnings = [{ code: 'package_left', message }];
    const kept = undoResult({ runId: NEW_RUN, apps: rolls({ newGeneration: 9, warnings }) });
    expect(kept).toMatchObject({ apps: 'closed', changed: false, title: 'Nothing was undone' });
    expect(kept.facts).toContainEqual({ text: message });

    const partly = undoResult({ runId: NEW_RUN, apps: rolls({ removedRefs: ['org.example.Viewer'], warnings }) });
    expect(partly).toMatchObject({ apps: 'closed', changed: true, title: 'Partly undone' });
    expect(partly.facts).toEqual([{ text: '1 app', notes: ['Removed'] }, { text: message }, { text: NO_SETTINGS }]);

    // With the name of the package, the reason stands at the app.
    const named = undoResult({ runId: NEW_RUN, apps: rolls({ failedRefs: ['org.example.Clock'], warnings: [{ ...warnings[0], ref: 'org.example.Editor' }] }), nameApp: (ref) => ref.split('.')[2] });
    expect(named.facts.filter(({ app }) => app)).toEqual([
      { text: 'Clock', notes: ['It could not be removed'], app: 'org.example.Clock' }, { text: 'Editor', notes: [message], app: 'org.example.Editor' },
    ]);

    const failed = undoResult({ runId: NEW_RUN, apps: rolls({ partial: true, warnings }, { code: 'ROLLBACK_FAILED', message: 'A different app could not be removed.' }) });
    expect(failed).toMatchObject({ apps: 'open', title: 'Undo ran into a problem' });
  });

  it('calls no setting one of another setup when the undo named none', async () => {
    const engine = Object.assign(new UndoEngine([]), { records: 'interrupted', recovery: ['puts back', 'waits'] });
    const settings = await finishRestore((dryRun) => engine.revert(dryRun));
    const result = undoResult({ settings, runId: null });
    expect(result.title).toBe('Partly undone');
    expect(result.facts.map((fact) => fact.text)).toEqual(['1 setting', '1 setting has to wait', NO_APPS]);
  });
});
