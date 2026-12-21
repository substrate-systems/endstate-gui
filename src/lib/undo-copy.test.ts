import { describe, expect, it } from 'vitest';
import { setupLeftover, undoneVerdict } from './undo-copy';

describe('setupLeftover', () => {
  it('claims nothing stays only for a real run whose data shows no placed file', () => {
    expect(setupLeftover({ dryRun: false }, 0)).toBe('nothing');
    expect(setupLeftover({ homeManager: { activated: false }, configResolutions: [{ status: 'skipped' }] }, 0)).toBe('nothing');
  });

  it('names each kind of placed file the run reports', () => {
    expect(setupLeftover({}, 2)).toBe('files');
    expect(setupLeftover({ homeManager: { activated: true } }, 0)).toBe('files');
    expect(setupLeftover({ configResolutions: [{ status: 'restored' }] }, 0)).toBe('files');
  });

  it('cannot tell without a run, or from a preview that placed nothing', () => {
    expect(setupLeftover(undefined, 0)).toBe('unknown');
    expect(setupLeftover(null, 0)).toBe('unknown');
    expect(setupLeftover({ dryRun: true }, 0)).toBe('unknown');
  });

  it('cannot tell when a settings change could not be proven restored', () => {
    expect(setupLeftover({ configResolutions: [{ status: 'rollback_failed' }] }, 0)).toBe('unknown');
    expect(setupLeftover({ configResolutions: [{ status: 'rollback_failed' }, { status: 'restored' }] }, 0)).toBe('files');
  });
});

describe('undoneVerdict', () => {
  it('says "Undo complete" only when nothing stays', () => {
    expect(undoneVerdict('nothing')).toBe('Undo complete');
    expect(undoneVerdict('files')).not.toMatch(/complete/);
    expect(undoneVerdict('unknown')).not.toMatch(/complete/);
  });
});
