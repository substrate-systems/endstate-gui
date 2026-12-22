/**
 * An engine for undo tests that keeps the state of its runs, so that a test can ask what an undo
 * really changed and what the next look finds. It answers `revert`, `rollback` and `generations`
 * the way docs/contracts/cli-json-contract.md of the engine describes them.
 *
 * setup-flow-undo-walk.test.tsx lists which answers of the engine are modelled here.
 */
import type { EndstateError, EndstateGenerationsData, EndstateRevertData, EndstateRollbackData, RevertResultItem } from '../types';

export const OLD_RUN = 'apply-20261219-100000-000-aaaaaaaa-host';
export const NEW_RUN = 'apply-20261221-080000-000-bbbbbbbb-host';

export interface UndoRun {
  id: string;
  /** Package refs that the run installed. An empty list stands for a run that only upgraded or removed packages. */
  apps?: string[];
  /** The run also changed a preference of its first app. */
  preferences?: boolean;
  /** The run activated a Home Manager configuration. Without packages, no rollback by run id undoes it. */
  homeManager?: boolean;
  /** Files that the run restored. */
  files?: string[];
  /** Files of the run with nothing to put back, because it left them as they were. */
  inPlace?: string[];
  /** Desktop settings that changed after the run, so its undo leaves them. */
  edited?: string[];
  /** The desktop that holds the run's settings refuses to change them back now. */
  waits?: boolean;
  appsUndone?: boolean;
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
const HM_GENERATION = 3;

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
  /** Commands that fail with this error, or whose answer does not arrive. */
  readonly fails: Partial<Record<Call, Failure>> = {};
  /** Packages that their package manager does not remove now. */
  stuck: string[] = [];
  /** Runs before the command of this name answers, for a change between a preview and its undo. */
  before: Partial<Record<Call, () => void | Promise<void>>> = {};

  /** `runs` is ordered newest first. */
  constructor(readonly runs: UndoRun[]) {}

  run(id: string) {
    return this.runs.find((run) => run.id === id)!;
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

  generations = () => this.call('generations', undefined, () => {
    const generations: EndstateGenerationsData['generations'] = this.runs.filter((run) => run.apps || run.homeManager).flatMap((run) => [
      ...(run.removed && !run.appsUndone ? [{ runId: `part-of-${run.id}`, rollback: true }] : []),
      { runId: run.id, addedRefs: run.apps ?? [], ...(run.apps && { native: '5' }), ...(run.homeManager && { homeManager: { generation: 1 } }) },
    ]);
    const undone = this.runs.filter((run) => run.appsUndone).map((run) => ({ runId: `rollback-of-${run.id}`, rollback: true, revertsRunId: run.id }));
    return answer<EndstateGenerationsData>('generations', { generations: [...undone, ...generations] });
  });

  /** What of an interrupted restore a command puts back before its own work. */
  private recover(dryRun: boolean): string[] {
    const run = this.runs.find(({ id }) => id === this.interruptedRun);
    if (!dryRun) {
      this.records = 'fine';
      if (run) run.filesUndone = true;
    }
    return run?.files ?? [OTHER_FILE];
  }

  rollback = (runId: string, dryRun: boolean) => this.call(dryRun ? 'rollback preview' : 'rollback live', runId, () => {
    const refused = (message: string, remediation?: string) => answer('rollback', undefined, { code: 'GENERATION_NOT_FOUND', message, remediation });
    const run = this.runs.find(({ apps, homeManager, appsUndone }) => (apps || homeManager) && !appsUndone);
    if (!run) return refused('There is no outstanding apply run.');
    if (runId !== run.id) return refused('Only the newest outstanding apply run can be undone.');
    if (!run.apps) {
      return refused(`Generation ${HM_GENERATION} has no native rollback anchor.`, 'Only generations committed by a native-rollback backend can be rolled back to.');
    }
    const [owner] = run.apps;
    const undoesPreference = run.preferences && !run.preferenceUndone;
    const hold = undoesPreference ? HOLDS[this.records] : undefined;
    const warnings = [];
    if (undoesPreference && this.records === 'interrupted') {
      const targets = this.recover(dryRun).join(', ');
      warnings.push({
        code: 'interrupted_restore_undone',
        message: dryRun ? `An earlier restore was interrupted, so this command would undo it first. It would change back: ${targets}. The preview shows them as they are now.`
          : `An earlier restore was interrupted, so this command undid it first. It changed back: ${targets}.`,
      });
    }
    const left = run.apps.filter((ref) => !run.removed?.includes(ref));
    const going = left.filter((ref) => !hold || ref !== owner);
    const failedRefs = dryRun ? [] : going.filter((ref) => this.stuck.includes(ref));
    const removedRefs = going.filter((ref) => !failedRefs.includes(ref));
    if (hold) {
      warnings.push({ code: 'recovery_required', moduleId: 'apps.example', message: `theme of Example is not undone. ${hold}${left.includes(owner) ? ` Until then, ${owner} stays installed.` : ''}` });
    }
    const partial = failedRefs.length > 0 || !!hold;
    if (!dryRun) {
      run.removed = [...run.removed ?? [], ...removedRefs];
      run.preferenceUndone = run.preferenceUndone || (undoesPreference && !hold);
      run.appsUndone = !partial;
    }
    const data: EndstateRollbackData = {
      dryRun, removedRefs, warnings,
      ...(run.preferences && {
        settings: !undoesPreference ? [] : [{
          appId: 'example', moduleId: 'apps.example', id: 'theme', class: 'exact',
          ...(hold ? { status: 'skipped', reason: 'recovery_required' } : { status: dryRun ? 'planned' : 'reverted' }),
        }],
      }),
      ...(!run.apps.length && { toNative: '4' }),
      ...(failedRefs.length && { failedRefs }),
      ...(partial && !dryRun && { partial }),
    };
    // Without preferences a partial rollback is a successful answer.
    const failed = partial && !dryRun && run.preferences;
    return answer('rollback', data, failed ? { code: 'ROLLBACK_FAILED', message: failedRefs.length ? 'Some packages could not be removed.' : warnings[warnings.length - 1].message } : undefined);
  });

  revert = (dryRun: boolean, skipPending = false) => this.call(dryRun ? 'revert preview' : 'revert live', undefined, () => {
    let recovered: string[] = [];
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
    const waiting: RevertResultItem[] = [];
    for (const run of this.runs) {
      if (!(run.files || run.inPlace || run.edited) || run.filesUndone) continue;
      if (run.waits) {
        waiting.push(...(run.files ?? []).map((file) => ({
          id: file, targetPath: file, type: 'revert', status: 'pending', restoreRunId: run.id,
          reason: 'KDE Plasma does not run.', remediation: 'Log in to a Plasma session. Then undo again.',
        })));
        if (skipPending) continue;
        break;
      }
      if (!dryRun) {
        run.filesUndone = true;
        this.calls[this.calls.length - 1] += ` ${run.id}`;
      }
      return this.reverted(dryRun, run, recovered, waiting);
    }
    return this.reverted(dryRun, null, recovered, waiting);
  });

  /** The engine lists what it put back of an interrupted restore as `reverted` too, without saying which entries those are. */
  private reverted(dryRun: boolean, run: UndoRun | null, recovered: string[], waiting: RevertResultItem[]) {
    const items = (files: string[] = [], status: string, reason: string | null = null) =>
      files.map((file) => ({ id: file, targetPath: file, type: 'revert', status, reason }));
    const changed = [...recovered, ...run?.files ?? []];
    return answer<EndstateRevertData>('revert', {
      dryRun, revertedRestoreRunId: run?.id ?? null, revertCount: changed.length, skipCount: run?.inPlace?.length ?? 0, failCount: 0,
      pendingCount: waiting.length, keptCount: run?.edited?.length ?? 0, backupLocation: !dryRun && changed.length ? '/state/backups/one' : null,
      results: [
        ...items(changed, dryRun ? 'dry-run' : 'reverted'),
        ...items(run?.inPlace, 'skip', 'nothing to revert'),
        ...items(run?.edited, 'kept', 'changed after the restore, so it stays as it is'),
        ...waiting,
      ],
    });
  }
}
