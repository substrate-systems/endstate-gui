import type { EngineExecResult } from './engine-exec';
import type { EndstateEnvelope, EndstateRollbackData } from '../types';

export type RollbackResult = EngineExecResult<EndstateEnvelope<EndstateRollbackData>>;

/**
 * Undo the newest outstanding setup run when the screen does not hold its id,
 * which is the case once the setup screen has been left. The engine picks that
 * run; this only chooses how the undo is asked for.
 *
 * Preferences undo together with their run only under `--enable-restore`. For a
 * run with no preferences the engine refuses that flag with GENERATION_NOT_FOUND
 * before it changes anything, and the plain undo is the answer. A second
 * GENERATION_NOT_FOUND then means the engine has no outstanding run.
 */
export async function rollbackNewestRun(
  run: (args: string[]) => Promise<RollbackResult>,
  dryRun: boolean,
): Promise<RollbackResult> {
  const mode = dryRun ? '--dry-run' : '--confirm';
  const together = await run(['--enable-restore', mode]);
  if (together.envelope?.error?.code !== 'GENERATION_NOT_FOUND') return together;
  // Relies on engine 2.35.7: a bare rollback with --enable-restore fails with GENERATION_NOT_FOUND on the Nix path only (the driver path ignores the flag, --run-id drops it), and the confirm call is not pinned to the previewed run.
  return run([mode]);
}

/** Whether a preview names something the undo would change. */
export function rollbackHasChanges(result: RollbackResult): boolean {
  const data = result.envelope?.data;
  return result.envelope?.success === true && !!data
    && (!!data.removedRefs?.length || !!data.removedPackages?.length || !!data.settings?.length);
}

/** Whether the engine reports that it has no outstanding run to undo. */
export function rollbackFoundNoRun(result: RollbackResult): boolean {
  return result.envelope?.error?.code === 'GENERATION_NOT_FOUND';
}
