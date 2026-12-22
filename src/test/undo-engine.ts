/**
 * An engine for undo tests that keeps the state of its runs, so that a test can ask what an undo
 * really changed and what the next look finds. It answers `revert`, `rollback` and `generations`
 * the way docs/contracts/cli-json-contract.md of the engine describes them.
 */
import type { EndstateError, RevertResultItem } from '../types';

export const OLD_RUN = 'apply-20261219-100000-000-aaaaaaaa-host';
export const NEW_RUN = 'apply-20261221-080000-000-bbbbbbbb-host';

export interface UndoRun {
  id: string;
  /** Package refs that the run installed. */
  apps?: string[];
  /** The run changed app preferences, so its rollback looks at the restore records first. */
  preferences?: boolean;
  /** Files that the run restored. */
  files?: string[];
  /** The desktop that holds the run's settings refuses to change them back now. */
  waits?: boolean;
  appsUndone?: boolean;
  filesUndone?: boolean;
}

/** What stands in the way in the engine's restore records. */
export type Records = 'fine' | 'interrupted' | 'damaged' | 'stray file';
type Call = 'rollback preview' | 'rollback live' | 'revert preview' | 'revert live' | 'generations';

const RECORD = '/state/config-restore/transactions/record-1';
export const DAMAGED = {
  message: `Endstate cannot use its restore records in ${RECORD}. The rollback of this run does not start, so its app preferences and its packages stay.`,
  remediation: `Check that Endstate can read and write ${RECORD} and the files in it. If one of them is missing or changed, put it back from a backup. Then run the command again.`,
};
export const STRAY = {
  message: 'Endstate keeps its restore records in /state/config-restore/transactions, and /state/config-restore/transactions/notes.txt is not one of them. The rollback of this run does not start, so its app preferences and its packages stay.',
  remediation: 'Move /state/config-restore/transactions/notes.txt to another folder. Then run the command again.',
};
const diagnosticOf = (records: Records) => records === 'stray file'
  ? 'config restore recovery required for transaction "notes.txt": unexpected transaction-store entry'
  : 'config restore recovery required for transaction "record-1": invalid terminal record';

function answer(command: string, data: unknown, error?: EndstateError) {
  return {
    success: !error,
    envelope: {
      schemaVersion: '1.0', cliVersion: 'test', command, runId: `${command}-run`, timestampUtc: '2026-12-22T10:00:00Z',
      success: !error, data: error ? undefined : data, error: error ?? null,
    },
    ...(error ? { error: { kind: 'command_failed', message: error.message } } : {}),
    stdout: '', stderr: '', exitCode: error ? 1 : 0,
  } as never;
}

export class UndoEngine {
  /** Every command in order; a live one names the run that it changed. */
  readonly calls: string[] = [];
  records: Records = 'fine';
  /** The run whose restore was interrupted: finishing that restore puts its files back. */
  interruptedRun?: string;
  /** Commands that fail with this error, or that return nothing at all. */
  readonly fails: Partial<Record<Call, EndstateError | 'no answer'>> = {};
  /** Runs before the command of this name answers, for a change between a preview and its undo. */
  before: Partial<Record<Call, () => void | Promise<void>>> = {};

  /** `runs` is ordered newest first. */
  constructor(readonly runs: UndoRun[]) {}

  run(id: string) {
    return this.runs.find((run) => run.id === id)!;
  }

  private async start(call: Call, run?: string): Promise<EndstateError | undefined> {
    this.calls.push(run ? `${call} ${run}` : call);
    await this.before[call]?.();
    const failure = this.fails[call];
    if (failure === 'no answer') throw new Error('Endstate stopped responding.');
    return failure;
  }

  generations = async () => {
    const failure = await this.start('generations');
    if (failure) return answer('generations', undefined, failure);
    const withApps = this.runs.filter((run) => run.apps);
    return answer('generations', {
      generations: [
        ...withApps.filter((run) => run.appsUndone).map((run) => ({ runId: `rollback-of-${run.id}`, rollback: true, revertsRunId: run.id })),
        ...withApps.map((run) => ({ runId: run.id })),
      ],
    });
  };

  rollback = async (runId: string, dryRun: boolean) => {
    const failure = await this.start(dryRun ? 'rollback preview' : 'rollback live', runId);
    if (failure) return answer('rollback', undefined, failure);
    const newest = this.runs.find((run) => run.apps && !run.appsUndone);
    if (!newest) return answer('rollback', undefined, { code: 'GENERATION_NOT_FOUND', message: 'There is no outstanding apply run.' });
    if (runId !== newest.id) {
      return answer('rollback', undefined, { code: 'GENERATION_NOT_FOUND', message: 'Only the newest outstanding apply run can be undone.' });
    }
    if (newest.preferences && (this.records === 'damaged' || this.records === 'stray file')) {
      const cause = this.records === 'damaged' ? DAMAGED : STRAY;
      return answer('rollback', undefined, {
        code: 'RESTORE_FAILED', ...cause, detail: { reason: 'recovery_required', diagnostic: diagnosticOf(this.records) },
      });
    }
    if (!dryRun) newest.appsUndone = true;
    return answer('rollback', { dryRun, removedRefs: newest.apps });
  };

  revert = async (dryRun: boolean, skipPending = false) => {
    const failure = await this.start(dryRun ? 'revert preview' : 'revert live');
    if (failure) return answer('revert', undefined, failure);
    if (this.records !== 'fine') {
      const recovery = { reason: 'recovery_required', diagnostic: diagnosticOf(this.records) };
      if (dryRun && this.records === 'stray file') {
        return answer('revert', undefined, {
          code: 'RESTORE_FAILED', message: 'Failed to inspect configuration restore history.', detail: { reason: 'unexpected transaction-store entry "notes.txt"' },
        });
      }
      if (dryRun) {
        return answer('revert', undefined, {
          code: 'RESTORE_FAILED', message: 'An interrupted configuration restore blocks the revert preview.', detail: recovery,
          remediation: 'Run the restore or revert again to finish the interrupted restore, then preview the revert.',
        });
      }
      if (this.records !== 'interrupted') {
        return answer('revert', undefined, {
          code: 'RESTORE_FAILED', message: 'Configuration revert recovery failed.', detail: recovery,
          remediation: 'Resolve the pending configuration recovery failure, then retry.',
        });
      }
      this.records = 'fine';
      const interrupted = this.runs.find((run) => run.id === this.interruptedRun);
      if (interrupted) interrupted.filesUndone = true;
    }
    const waiting: RevertResultItem[] = [];
    for (const run of this.runs) {
      if (!run.files || run.filesUndone) continue;
      if (run.waits) {
        waiting.push(...run.files.map((file) => ({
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
      return this.reverted(dryRun, run, waiting);
    }
    return this.reverted(dryRun, null, waiting);
  };

  private reverted(dryRun: boolean, run: UndoRun | null, waiting: RevertResultItem[]) {
    const files = run?.files ?? [];
    return answer('revert', {
      dryRun, revertedRestoreRunId: run?.id ?? null, revertCount: files.length, skipCount: 0, failCount: 0,
      pendingCount: waiting.length, keptCount: 0, backupLocation: !dryRun && run ? '/state/backups/one' : null,
      results: [
        ...files.map((file) => ({ id: file, targetPath: file, type: 'revert', status: dryRun ? 'dry-run' : 'reverted', reason: null })),
        ...waiting,
      ],
    });
  }
}
