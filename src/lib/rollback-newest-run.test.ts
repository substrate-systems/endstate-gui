import { describe, it, expect } from 'vitest';
import { rollbackFoundNoRun, rollbackHasChanges, rollbackNewestRun, type RollbackResult } from './rollback-newest-run';

function answer(data: Record<string, unknown> | null, code?: string): RollbackResult {
  return {
    success: !code,
    envelope: {
      schemaVersion: '1.0', cliVersion: 'test', command: 'rollback', runId: 'r', timestampUtc: '2026-12-21T00:00:00Z',
      success: !code,
      data: data ?? undefined,
      error: code ? { code, message: 'engine text' } : undefined,
    },
    stdout: '', stderr: '', exitCode: code ? 1 : 0,
  } as never;
}

describe('rollbackNewestRun', () => {
  it('undoes a run with preferences together with them in one call', async () => {
    const asked: string[][] = [];
    const result = await rollbackNewestRun(async args => { asked.push(args); return answer({ dryRun: true, settings: [{ id: 'a' }] }); }, true);
    expect(asked).toEqual([['--enable-restore', '--dry-run']]);
    expect(rollbackHasChanges(result)).toBe(true);
  });

  it('asks for the plain undo when the engine refuses preferences for a run that has none, on a preview and on a confirmed undo', async () => {
    for (const dryRun of [true, false]) {
      const asked: string[][] = [];
      const result = await rollbackNewestRun(async args => {
        asked.push(args);
        return args.includes('--enable-restore') ? answer(null, 'GENERATION_NOT_FOUND') : answer({ dryRun, removedRefs: ['ripgrep'] });
      }, dryRun);
      expect(asked).toEqual([['--enable-restore', dryRun ? '--dry-run' : '--confirm'], [dryRun ? '--dry-run' : '--confirm']]);
      expect(rollbackHasChanges(result)).toBe(true);
    }
  });

  it('reports no run to undo when the plain undo finds none either, and keeps any other refusal as it is', async () => {
    const none = await rollbackNewestRun(async () => answer(null, 'GENERATION_NOT_FOUND'), true);
    expect(rollbackFoundNoRun(none)).toBe(true);
    const asked: string[][] = [];
    const refused = await rollbackNewestRun(async args => { asked.push(args); return answer(null, 'ROLLBACK_FAILED'); }, true);
    expect(asked).toHaveLength(1);
    expect(rollbackFoundNoRun(refused)).toBe(false);
  });

  it('does not count a preview that names nothing as an undo', () => {
    expect(rollbackHasChanges(answer({ dryRun: true, toNative: 'previous' }))).toBe(false);
  });
});
