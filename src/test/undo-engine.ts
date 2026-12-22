/**
 * An engine for undo tests that keeps the state of its runs, so that a test can ask what an undo
 * really changed and what the next look finds. It answers `revert`, `rollback` and `generations`
 * the way the code and docs/contracts/cli-json-contract.md of the engine describe them.
 *
 * Every answer that the engine can give, by the fields that the app reads. "+": given here. "=": given
 * by hand in a test of the app. "-": cannot happen. R is the run that the answer names, "reverted" stands
 * for revertCount > 0, "skip/kept" for entries that no undo changes, "pending R" for those of R that wait.
 * A change of the engine's answers starts here.
 *
 * revert                                                             dry run  live
 * no run, all counts 0                                               +        +
 * no run, reverted or kept: a journal without a run id               =        =
 * after recovery_required, a live revert first finishes the interrupted restore. No entry says that it
 * belongs to that restore, but a pending one names its run. "I" stands for the interrupted restore:
 *   no run, reverted, with or without kept: I's, or such a journal's -        +
 *   no run, 0 reverted, kept: its setting changed since              -        +
 *   no run, all counts 0: its files had their earlier content        -        +
 *   R, reverted or kept: I's, R's or both                            -        + also with 0 reverted
 *   as above, pending I: only the write is refused, I stays open     -        + the next dry run refuses again
 * R, reverted, with or without skip/kept                             +        + backupLocation
 * R, 0 reverted, skip/kept                                           +        + closes R
 * R, reverted, pending R                                             +        + leaves the pending part open
 * R, 0 reverted, skip/kept, pending R                                +        + the same
 * no run, pending R; the walk stops here without --skip-pending      +        + changes nothing
 * an older R as above, pending of the runs that --skip-pending passed +       +
 * any R, pending of a restore that was interrupted                   +        +
 * pending R, which the dry run listed as a change                    -        + a refusal that only the write shows
 * RESTORE_FAILED recovery_required, recovery_failed, cause in words  +        +
 * RESTORE_FAILED target_changed_since_restore                        +        + = also with backupLocation, after a part
 * failCount > 0                                                      -        - the engine reports an error instead
 *
 * rollback --run-id --enable-restore, "P" for removedRefs and removedPackages
 * P or toNative, preferences planned                                 +        + reverted, newGeneration
 * P and toNative                                                     =        =
 * preference kept: no P, packages_kept                               +        + closes the run
 * preference skipped, app may run: no P                              +        + ROLLBACK_FAILED, partial
 * preference skipped, its records or file unusable: P of what can go  +        + ROLLBACK_FAILED, partial
 * nothing named, only the record is left                             +        + newGeneration
 * some packages stay: failedRefs, partial                            -        + without preferences a success
 * no package goes, without preferences: detail.failed, no data       -        + ROLLBACK_FAILED
 * no package goes, with preferences: failedRefs, empty P             -        + ROLLBACK_FAILED
 * stopped before the packages: empty P, toNative of the preview      -        + ROLLBACK_FAILED, no newGeneration
 * the work done and not recorded: P, PROVENANCE_WRITE_FAILED         -        =
 * GENERATION_NOT_FOUND: no run is open, a newer one is, no anchor    +        +
 * any other error, before the work: no data                           +        +
 * any other code in the work, with preferences: data, partial        -        = toNative of the preview, no newGeneration
 * finished an interrupted restore first, only with preferences       +        +
 *   interrupted_restore_undone names what changed back, setting_conflict what was kept, or nothing says so
 * preferences skipped for several reasons: a warning for each        =        = the error has one reason or all
 * A coming engine names in a failed answer only what the rollback did (`namesOnlyWork`):
 *   toNative only after the switch, no package goes: failedRefs, partial, also without preferences      +
 *   preferences that cannot be written: failed, setting_write_failed, or setting_conflict with a module +
 *   the uninstaller gone after the first package: P, failedRefs, partial, a success                     =
 *   refused after it finished an interrupted restore: no data, the error says it in words only          -
 * A coming engine names what a live revert changed back before it failed, in the message alone          =
 *
 * Each command can also give no answer, lose its answer after the work, or succeed without data.
 *
 * It is also a small computer. `computer` holds what is in each file and which apps are there, and only what an
 * engine really does changes it: a setup when the test starts, and later the live commands. So a test can
 * hold a screen against the computer, and not against a rule about the fields of an answer. `result` is what
 * the setup said it did, which the app has only while it runs.
 */
import type { SetupRecord } from '../lib/setup-record';
import type { EndstateError, EndstateGenerationsData, EndstateRevertData, EndstateRollbackData, RestoreResult, RevertResultItem } from '../types';

export const OLD_RUN = 'apply-20261219-100000-000-aaaaaaaa-host';
export const NEW_RUN = 'apply-20261221-080000-000-bbbbbbbb-host';

export interface UndoRun {
  id: string;
  /** Package refs that the run installed. An empty list stands for a run that only upgraded or removed packages. */
  apps?: string[];
  /** The run also changed a preference of its first app. */
  preferences?: boolean;
  /** That preference changed after the run, so an undo keeps it and the packages, and closes the run. */
  preferenceEdited?: boolean;
  /** The packages that the run updated have no package generation, so no rollback by run id undoes the run. */
  noAnchor?: boolean;
  /** The run activated a Home Manager configuration. Without packages, no rollback by run id undoes it. */
  homeManager?: boolean;
  /** Files that the run restored. */
  files?: string[];
  /** Files of the run with nothing to put back, because it left them as they were. */
  inPlace?: string[];
  /** Files that the run replaced without a copy. A revert says the same of them as of `inPlace`, and they keep its content. */
  replaced?: string[];
  /** Files that the person edited after the run restored them. The engine refuses to undo the run's restore, also in a preview. */
  editedFiles?: string[];
  /** Files that the run could not finish. It left half of one, and a revert has nothing to put back for it. */
  failed?: string[];
  /** Files of a set of settings that failed. The engine put them back itself, and no revert lists them. */
  rolledBack?: string[];
  /** Desktop settings that changed after the run, so its undo leaves them. */
  edited?: string[];
  /** Desktop settings that the run restored. */
  desktop?: string[];
  /**
   * The desktop refuses to change them back: now, only once Endstate writes them, or while Endstate
   * recovers this run's own interrupted restore.
   */
  waits?: 'now' | 'on write' | 'interrupted';
  appsUndone?: boolean;
  /** A rollback to an older generation took the packages back, and no record names the run. */
  passed?: boolean;
  filesUndone?: boolean;
  /** Packages that an undo removed, also one that did not finish. */
  removed?: string[];
  preferenceUndone?: boolean;
}

/**
 * What stands in the way in the engine's restore records: a restore that was interrupted; one with a
 * file that was edited since; one whose record lost a backup; one whose record does not say what it
 * wrote; another file in the folder of the records; a folder that the engine cannot open.
 */
export type Records = 'fine' | 'interrupted' | 'edited file' | 'damaged' | 'unnamed targets' | 'stray file' | 'unreadable';
type Call = 'rollback preview' | 'rollback live' | 'revert preview' | 'revert live' | 'generations';
/**
 * 'no answer': the call fails before it does anything. 'answer lost': it does its work, and fails
 * then. 'empty answer': it does its work, reports success and returns no data. The last two happen once.
 */
type Failure = EndstateError | 'no answer' | 'answer lost' | 'empty answer';

const STORE = '/state/config-restore';
const RECORD = `${STORE}/v1/transactions/record-1`;
const OTHER_FILE = '/home/example/.otherrc';
const OTHER_SETTING = 'kconfig:kwinrc[Windows]ElectricBorder';
/** What a run changes on the computer beside files and the apps that it names. */
export const PACKAGES = 'the packages that it updated';
export const PREFERENCE = 'the preference of its first app';
export const HOME_MANAGER = 'the files of Home Manager';
/** The run of an interrupted restore that no test names. */
const OTHER_RUN = 'apply-20261220-100000-000-dddddddd-host';
export const NOT_WRITTEN = 'Cannot undo theme of Example in /home/example/.config/example.json: permission denied. Check that Endstate can read and write that file, then undo again.';
const KEPT = 'changed after the restore, so it stays as it is';
interface Recovered { back: string[]; kept: string[]; waits: string[] }
const NO_ANCHOR = 3;
/** Why an app preference waits in a rollback while its app runs. */
export const RUNNING = 'Example is running. Its preferences are not undone while it runs. Close it, then undo again.';

const interrupted = (cause: string) => `config restore recovery required for transaction "record-1": ${cause}`;
/** A preview does not look at the files of an interrupted restore, so it does not know of an edited one. */
const NOT_LOOKED_AT = interrupted('open journal/committed.json: no such file or directory');
const DIAGNOSTIC: Record<Exclude<Records, 'fine'>, string> = {
  interrupted: NOT_LOOKED_AT,
  'edited file': interrupted(`${OTHER_FILE}: target changed since the restore`),
  damaged: interrupted('backup digest differs from its record'),
  'unnamed targets': interrupted('unexpected end of JSON input'),
  'stray file': 'config restore recovery required for transaction "notes.txt": unexpected transaction-store entry',
  unreadable: `open ${STORE}/v1/mutation.lock: permission denied`,
};
const CHANGE_BACK = `Change ${OTHER_FILE} back to the state the restore wrote or to its earlier state`;
const twoWaysOut = (folder: string, given: string) =>
  `Check that Endstate can read and write ${folder} and the files in it. If one of them is missing or changed, put it back from a backup, or move that folder to another place. After the move, Endstate can no longer undo ${given}. Then run the command again.`;
/** Why an app preference waits in a rollback, for each record that can hold one. */
export const HOLDS: Partial<Record<Records, string>> = {
  'edited file': `An earlier restore was interrupted, and its changes stay for now. ${OTHER_FILE} changed after the restore. ${CHANGE_BACK}. Then run the command again.`,
  damaged: `An earlier restore was interrupted, and its changes stay for now. Endstate cannot use its restore records in ${RECORD}. ${twoWaysOut(RECORD, 'that restore, so its changes stay')}`,
  'unnamed targets': `Endstate cannot use its restore records in ${RECORD}, so it does not know what an interrupted restore wrote. ${twoWaysOut(RECORD, 'that restore, so its changes stay')}`,
  unreadable: `Endstate cannot use its restore records in ${STORE}, so it does not know what an interrupted restore wrote. ${twoWaysOut(STORE, 'any earlier restore')}`,
};

function answer<T>(command: string, data: T | undefined, error?: EndstateError) {
  return {
    success: !error,
    envelope: {
      schemaVersion: '1.0', cliVersion: 'test', command, runId: `${command}-run`, timestampUtc: '2026-12-22T10:00:00Z',
      success: !error, data, error: error ?? null,
    },
    ...(error ? { error: { kind: 'command_failed', message: error.message } } : {}),
    stdout: '', stderr: '', exitCode: error ? 1 : 0,
  } as never;
}

export class UndoEngine {
  /** Every command in order; a live one names the run that it changed. */
  readonly calls: string[] = [];
  /** Every answer that arrived, as text. */
  said = '';
  records: Records = 'fine';
  /** The run whose restore was interrupted: finishing that restore puts its files back. */
  interruptedRun?: string;
  /**
   * What a command does that finishes the interrupted restore: it puts a file back, keeps a desktop
   * setting that changed since, or, when the list is empty, finds everything as before. 'waits': the
   * desktop refuses the write, so the restore stays interrupted, and a preview does not know that.
   */
  recovery: Array<'puts back' | 'keeps' | 'waits'> = ['puts back'];
  /** Commands that fail with this error, or whose answer does not arrive. */
  readonly fails: Partial<Record<Call, Failure>> = {};
  /** Packages that their package manager does not remove now. */
  stuck: string[] = [];
  /** The app that has the preference runs. */
  running = false;
  /** A live rollback stops before it removes a package: at the write of a preference, or at the switch of the package profile. */
  stops?: 'preference' | 'profile';
  /** The coming engine: a failed rollback names only what it did, and the preference that it could not write. */
  namesOnlyWork = false;
  private readonly wentBack: EndstateGenerationsData['generations'] = [];
  /** Runs before the command of this name answers, for a change between a preview and its undo. */
  before: Partial<Record<Call, () => void | Promise<void>>> = {};

  /** What each file, setting and app on the computer holds now. One that is not here does not exist. */
  readonly computer: Record<string, string | undefined> = {};
  /** The same before each run. */
  private readonly earlier: Record<string, Record<string, string | undefined>> = {};
  /** The runs as they were set up, whatever an undo has changed since. */
  private readonly setUp: UndoRun[];

  /** `runs` is ordered newest first. */
  constructor(readonly runs: UndoRun[]) {
    this.setUp = structuredClone(runs);
    for (const run of this.setUp) for (const file of run.inPlace ?? []) this.computer[file] = 'original';
    for (const run of [...this.setUp].reverse()) {
      this.earlier[run.id] = { ...this.computer };
      const now = `from ${run.id}`;
      const put = (keys: string[] = [], content = now) => keys.forEach((key) => { this.computer[key] = content; });
      if (!run.appsUndone && !run.passed) put([...run.apps ?? [], ...(run.apps && !run.apps.length ? [PACKAGES] : [])]);
      if (run.preferences && !run.preferenceUndone && !run.appsUndone) put([PREFERENCE], run.preferenceEdited ? 'edited' : now);
      if (run.homeManager) put([HOME_MANAGER]);
      put(run.replaced);
      put(run.failed, `half ${now}`);
      if (!run.filesUndone) {
        put([...run.files ?? [], ...run.desktop ?? []]);
        put([...run.editedFiles ?? [], ...run.edited ?? []], 'edited');
      }
    }
  }

  /** The keys of what a run changed and that are not as they were before it. */
  notBack(id: string): string[] {
    const run = this.setUp.find((one) => one.id === id)!;
    const changed = [
      ...run.apps ?? [], ...(run.apps ? [PACKAGES] : []), ...(run.preferences ? [PREFERENCE] : []), ...(run.homeManager ? [HOME_MANAGER] : []),
      ...[run.files, run.desktop, run.edited, run.editedFiles, run.replaced, run.failed].flatMap((files) => files ?? []),
    ];
    return changed.filter((key) => this.computer[key] !== this.earlier[id][key]);
  }

  /** What a run changed becomes what it was before. */
  private putBack(run: UndoRun | undefined, keys: string[]) {
    if (run) keys.forEach((key) => { this.computer[key] = this.earlier[run.id][key]; });
  }

  run(id: string) {
    return this.runs.find((run) => run.id === id)!;
  }

  /** The run's own result. Its rows tell a file that was in place from one that the run replaced without a copy. */
  result(id: string): SetupRecord {
    const run = this.setUp.find((one) => one.id === id)!;
    const { apps = [], preferences, homeManager, files = [], desktop = [], edited = [], editedFiles = [], replaced = [], failed = [], rolledBack = [], inPlace = [] } = run;
    const rows = (targets: string[], status: RestoreResult['status'], more: Partial<RestoreResult> = {}): RestoreResult[] =>
      targets.map((target) => ({ id: target, source: 'payload', target, status, backupCreated: false, targetExistedBefore: true, ...more }));
    return {
      // The engine also calls a package installed that it only updated.
      actions: (run.apps && !apps.length ? [PACKAGES] : apps).map((ref) => ({ type: 'app', id: ref, ref, driver: 'flatpak', name: ref, status: 'installed' })),
      settings: preferences ? [{ appId: 'example', moduleId: 'apps.example', id: 'theme', class: 'exact', status: 'applied' }] : [],
      ...(homeManager && { homeManager: { activated: true } }),
      configResolutions: rolledBack.map(() => ({ captureId: 'set', status: 'rolled_back' })),
      restoreItems: [
        ...rows([...files, ...desktop, ...edited, ...editedFiles], 'restored', { backupCreated: true }), ...rows(replaced, 'restored'),
        ...rows(failed, 'failed'), ...rows(rolledBack, 'failed', { captureId: 'set' }), ...rows(inPlace, 'skipped_up_to_date'),
      ],
    };
  }

  private async call(call: Call, run: string | undefined, work: () => never): Promise<never> {
    this.calls.push(run ? `${call} ${run}` : call);
    await this.before[call]?.();
    const failure = this.fails[call];
    if (failure === 'no answer') throw new Error('Endstate stopped responding.');
    const result = typeof failure === 'object' ? answer(call.split(' ')[0], undefined, failure) : work();
    if (failure === 'answer lost' || failure === 'empty answer') delete this.fails[call];
    if (failure === 'answer lost') throw new Error('Endstate stopped responding.');
    if (failure === 'empty answer') return answer(call.split(' ')[0], undefined);
    this.said += JSON.stringify(result);
    return result;
  }

  private number(run: UndoRun) {
    return this.runs.length - this.runs.indexOf(run);
  }

  /** The person ran `endstate rollback --to` with the generation of a run: what newer runs did to packages is taken back. */
  rollbackTo(runId: string) {
    const target = this.run(runId);
    const newer = this.runs.slice(0, this.runs.indexOf(target)).filter((run) => run.apps && !run.noAnchor && !run.appsUndone);
    newer.forEach((run) => { run.passed = true; this.putBack(run, [...run.apps!, PACKAGES]); });
    this.wentBack.unshift(
      { runId: 'rollback-to', rollback: true, backend: 'nix', native: '6', revertedNativeAfter: this.number(target) },
      { runId: 'rollback-to', rollback: true, backend: 'flatpak', removedRefs: newer.flatMap((run) => run.apps!) },
    );
  }

  generations = () => this.call('generations', undefined, () => {
    const generations: EndstateGenerationsData['generations'] = this.runs.filter((run) => run.apps || run.homeManager).flatMap((run) => {
      const record = { runId: run.id, number: this.number(run) };
      return [
        ...(run.removed && !run.appsUndone ? [{ runId: `part-of-${run.id}`, rollback: true, backend: 'flatpak', removedRefs: run.removed }] : []),
        ...(run.preferences ? [{ ...record, backend: 'settings' }] : []),
        {
          ...record, ...(run.homeManager && { homeManager: { generation: 1 } }),
          ...(run.apps?.length || run.noAnchor ? { backend: 'flatpak', addedRefs: run.apps } : { backend: 'nix', addedRefs: [], ...(run.apps && { native: '5' }) }),
        },
      ];
    });
    const undone = this.runs.filter((run) => run.appsUndone).map((run) => ({ runId: `rollback-of-${run.id}`, rollback: true, revertsRunId: run.id }));
    return answer<EndstateGenerationsData>('generations', { generations: [...undone, ...this.wentBack, ...generations] });
  });

  /** What a command does with an interrupted restore before its own work. */
  private recover(dryRun: boolean): Recovered {
    const run = this.runs.find(({ id }) => id === this.interruptedRun);
    if (!dryRun && !this.recovery.includes('waits')) {
      this.records = 'fine';
      if (this.recovery.includes('puts back')) this.putBack(run, run?.files ?? []);
      if (run) run.filesUndone = true;
    }
    return {
      back: this.recovery.includes('puts back') ? run?.files ?? [OTHER_FILE] : [],
      kept: this.recovery.includes('keeps') ? [OTHER_SETTING] : [],
      waits: this.recovery.includes('waits') ? [OTHER_SETTING] : [],
    };
  }

  /** The newest run that a rollback has something to do for. Without preferences, a run ends with its last package. */
  private outstanding() {
    return this.runs.find((run) => (run.apps || run.homeManager) && !run.appsUndone && !run.passed
      && (run.preferences || !run.apps?.length || run.apps.some((ref) => !run.removed?.includes(ref))));
  }

  rollback = (runId: string, dryRun: boolean) => this.call(dryRun ? 'rollback preview' : 'rollback live', runId, () => {
    const refused = (message: string, remediation?: string) => answer('rollback', undefined, { code: 'GENERATION_NOT_FOUND', message, remediation });
    const run = this.outstanding();
    if (!run) return refused('There is no outstanding apply run.');
    if (runId !== run.id) return refused('Only the newest outstanding apply run can be undone.');
    if (!run.apps || run.noAnchor) {
      return refused(`Generation ${NO_ANCHOR} has no native rollback anchor.`, 'Only generations committed by a native-rollback backend can be rolled back to.');
    }
    const [owner] = run.apps;
    const undoesPreference = !!run.preferences && !run.preferenceUndone;
    const kept = undoesPreference && !!run.preferenceEdited;
    const hold = undoesPreference && !this.running ? HOLDS[this.records] : undefined;
    const waits = (undoesPreference && this.running) || !!hold;
    const warnings: NonNullable<EndstateRollbackData['warnings']> = [];
    const { back, kept: keptFirst } = undoesPreference && this.records === 'interrupted' ? this.recover(dryRun) : { back: [], kept: [] };
    if (back.length) {
      const targets = back.join(', ');
      warnings.push({
        code: 'interrupted_restore_undone',
        message: dryRun ? `An earlier restore was interrupted, so this command would undo it first. It would change back: ${targets}. The preview shows them as they are now.`
          : `An earlier restore was interrupted, so this command undid it first. It changed back: ${targets}.`,
      });
    }
    warnings.push(...keptFirst.map((target) => ({ code: 'setting_conflict', message: `${target} ${KEPT}.` })));
    /** An error names what the recovery kept, too. */
    const naming = (message: string) => [message, ...keptFirst.map((target) => `${target} ${KEPT}.`)].join(' ');
    const left = run.apps.filter((ref) => !run.removed?.includes(ref));
    const going = kept || (waits && !hold) ? [] : left.filter((ref) => !hold || ref !== owner);
    // The package profile goes back as a whole, so it stays when an app that it holds has to stay.
    const switches = !run.apps.length && !kept && !waits;
    if (kept && left.length) warnings.push({ code: 'packages_kept', message: "This run's apps stay installed with the kept preferences. Uninstall them yourself if you no longer need them." });
    if (waits && !hold) warnings.push({ code: 'setting_app_running', moduleId: 'apps.example', message: RUNNING });
    if (hold) {
      warnings.push({ code: 'recovery_required', moduleId: 'apps.example', message: `theme of Example is not undone. ${hold}${left.includes(owner) ? ` Until then, ${owner} stays installed.` : ''}` });
    }
    const data = (status: string, packages: Partial<EndstateRollbackData>): EndstateRollbackData => ({
      dryRun, warnings, ...packages, ...(switches && !(this.namesOnlyWork && packages.partial) && { toNative: '4' }),
      ...(run.preferences && {
        settings: !undoesPreference ? [] : [{
          appId: 'example', moduleId: 'apps.example', id: 'theme', class: 'exact',
          ...(waits ? { status: 'skipped', reason: hold ? 'recovery_required' : 'setting_app_running' }
            : kept ? { status: 'kept', reason: 'setting_conflict' }
            : { status, ...(status === 'failed' && { reason: this.namesOnlyWork ? 'setting_write_failed' : 'setting_conflict' }) }),
        }],
      }),
    });
    if (dryRun) return answer('rollback', data('planned', { removedRefs: going }));

    const failed = (message: string, preference: string, packages: Partial<EndstateRollbackData> = {}, error: Partial<EndstateError> = {}) =>
      answer('rollback', run.preferences || (this.namesOnlyWork && packages.failedRefs) ? data(preference, { removedRefs: [], partial: true, ...packages }) : undefined, { code: 'ROLLBACK_FAILED', message: naming(message), ...error });
    if (this.stops === 'preference' && undoesPreference && !kept && !waits) {
      if (this.namesOnlyWork) {
        warnings.push({ code: 'setting_write_failed', moduleId: 'apps.example', message: NOT_WRITTEN });
        return failed(NOT_WRITTEN, 'failed');
      }
      return failed('Cannot restore a previous preference. Package removal did not start.', 'failed');
    }
    run.preferenceUndone ||= undoesPreference && !waits;
    if (undoesPreference && !waits && !kept) this.putBack(run, [PREFERENCE]);
    if (this.stops === 'profile' && switches) return failed('The package profile could not be switched.', 'reverted');
    const failedRefs = going.filter((ref) => this.stuck.includes(ref));
    const removedRefs = going.filter((ref) => !failedRefs.includes(ref));
    if (failedRefs.length && !removedRefs.length) {
      return failed('Rollback failed: no packages could be uninstalled.', 'reverted', { failedRefs },
        { detail: { failed: failedRefs.join(', ') }, remediation: 'Another installed package may depend on them; inspect the failed packages.' });
    }
    const partial = failedRefs.length > 0 || waits;
    run.removed = [...run.removed ?? [], ...removedRefs];
    run.appsUndone = !partial;
    this.putBack(run, [...removedRefs, ...(switches && !partial ? [PACKAGES] : [])]);
    const did = data('reverted', {
      removedRefs, ...(failedRefs.length && { failedRefs }), ...(partial && { partial }), ...((removedRefs.length || !partial) && { newGeneration: 9 }),
    });
    // Without preferences a partial rollback is a successful answer.
    return answer('rollback', did, partial && run.preferences
      ? { code: 'ROLLBACK_FAILED', message: naming(failedRefs.length ? 'Some packages could not be removed.' : warnings[warnings.length - 1].message) } : undefined);
  });

  revert = (dryRun: boolean, skipPending = false) => this.call(dryRun ? 'revert preview' : 'revert live', undefined, () => {
    let recovered: Recovered = { back: [], kept: [], waits: [] };
    if (this.records !== 'fine') {
      const refused = (message: string, detail: Record<string, string>, remediation?: string) =>
        answer('revert', undefined, { code: 'RESTORE_FAILED', message, detail, remediation });
      const diagnostic = DIAGNOSTIC[this.records];
      if (this.records === 'unreadable') {
        return refused('Configuration revert recovery failed.', { reason: 'recovery_failed', diagnostic }, 'Resolve the pending configuration recovery failure, then retry.');
      }
      if (dryRun && this.records === 'stray file') return refused('Failed to inspect configuration restore history.', { reason: 'unexpected generation transaction entry "notes.txt"' });
      if (dryRun && this.records === 'unnamed targets') return refused('Failed to inspect configuration restore history.', { reason: 'read transaction "record-1" intent: unexpected end of JSON input' });
      if (dryRun) {
        return refused('An interrupted configuration restore blocks the revert preview.', { reason: 'recovery_required', diagnostic: this.records === 'edited file' ? NOT_LOOKED_AT : diagnostic },
          'Run the restore or revert again to finish the interrupted restore, then preview the revert.');
      }
      if (this.records === 'edited file') {
        return refused('Configuration revert recovery failed.', { reason: 'recovery_required', diagnostic, target: OTHER_FILE }, `${CHANGE_BACK}, then retry.`);
      }
      if (this.records !== 'interrupted') {
        return refused('Configuration revert recovery failed.', { reason: 'recovery_required', diagnostic }, 'Resolve the pending configuration recovery failure, then retry.');
      }
      recovered = this.recover(false);
    }
    const pending = (targets: string[], restoreRunId: string): RevertResultItem[] => targets.map((target) => ({
      id: target, targetPath: target, type: 'revert', status: 'pending', restoreRunId,
      reason: 'KDE Plasma does not run.', remediation: 'Log in to a Plasma session. Then undo again.',
    }));
    const waiting = pending(recovered.waits, OTHER_RUN);
    for (const run of this.runs) {
      if (!(run.files || run.inPlace || run.replaced || run.failed || run.edited || run.editedFiles || run.desktop) || run.filesUndone) continue;
      if (run.editedFiles) {
        const [target] = run.editedFiles;
        return answer('revert', undefined, {
          code: 'RESTORE_FAILED', message: 'Configuration set cannot be reverted.', detail: { reason: 'target_changed_since_restore', target, diagnostic: `${target}: target changed since the restore` },
          remediation: `Change ${target} back to the state the restore wrote or to its earlier state, then revert again.`,
        });
      }
      const refuses = !!run.desktop && (run.waits === 'on write' ? !dryRun : !!run.waits);
      const now: UndoRun = { ...run, files: [...run.files ?? [], ...(refuses ? [] : run.desktop ?? [])] };
      if (refuses) {
        waiting.push(...pending(run.desktop!, run.id));
        // Nothing names a run of which all that is left waits. Only the flag passes it, or an interrupted one.
        if (run.waits === 'interrupted') continue;
        if (!now.files!.length && !now.inPlace && !now.replaced && !now.failed && !now.edited) {
          if (skipPending) continue;
          break;
        }
      }
      if (!dryRun) {
        this.putBack(run, now.files!);
        if (refuses) run.files = run.inPlace = run.replaced = run.failed = run.edited = undefined;
        else run.filesUndone = true;
        this.calls[this.calls.length - 1] += ` ${run.id}`;
      }
      return this.reverted(dryRun, now, recovered, waiting);
    }
    return this.reverted(dryRun, null, recovered, waiting);
  });

  /** The engine lists what it did with an interrupted restore too, without saying which entries those are. */
  private reverted(dryRun: boolean, run: UndoRun | null, recovered: Recovered, waiting: RevertResultItem[]) {
    const items = (files: string[] = [], status: string, reason: string | null = null) =>
      files.map((file) => ({ id: file, targetPath: file, type: 'revert', status, reason }));
    const changed = [...recovered.back, ...run?.files ?? []];
    const kept = [...recovered.kept, ...run?.edited ?? []];
    const skipped = [...run?.inPlace ?? [], ...run?.replaced ?? [], ...run?.failed ?? []];
    return answer<EndstateRevertData>('revert', {
      dryRun, revertedRestoreRunId: run?.id ?? null, revertCount: changed.length, skipCount: skipped.length, failCount: 0,
      // Finishing an interrupted restore keeps no copy.
      pendingCount: waiting.length, keptCount: kept.length, backupLocation: !dryRun && run?.files?.length ? '/state/backups/one' : null,
      results: [
        ...items(changed, dryRun ? 'dry-run' : 'reverted'),
        ...items(skipped, 'skip', 'nothing to revert'),
        ...items(kept, 'kept', KEPT),
        ...waiting,
      ],
    });
  }
}
