import type { RestoreTargetMapping } from '../types';

export function buildRestoreTargetArgs(
  mappings: RestoreTargetMapping[],
): string[] {
  return mappings.flatMap(({ captureId, targetInstanceId, restoreTarget }) => [
    '--restore-target',
    restoreTarget ?? `${captureId}=${targetInstanceId}`,
  ]);
}
