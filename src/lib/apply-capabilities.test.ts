import { describe, it, expect } from 'vitest';
import {
  engineSupportsApplyOnly,
  engineSupportsApplyRestoreTarget,
  manifestEntriesWord,
  undoPreviewBlock,
} from './apply-capabilities';
import type { EndstateCapabilitiesData } from '../types';

/** Build a capabilities payload in the real engine's map shape. */
function capsWithApplyFlags(flags: string[]): EndstateCapabilitiesData {
  return {
    commands: {
      apply: { supported: true, flags },
    },
  } as unknown as EndstateCapabilitiesData;
}

describe('manifestEntriesWord', () => {
  it('is the word that the engine gives, and nothing for an engine without the choice', () => {
    const caps = (features?: object) => ({ features }) as unknown as EndstateCapabilitiesData;
    expect(manifestEntriesWord(caps({ restoreFilter: { manifestEntries: '_manifest' } }))).toBe('_manifest');
    for (const older of [null, undefined, caps(), caps({}), caps({ restoreFilter: {} })]) expect(manifestEntriesWord(older)).toBeUndefined();
  });
});

describe('engineSupportsApplyOnly', () => {
  it('returns false for null/undefined capabilities', () => {
    expect(engineSupportsApplyOnly(null)).toBe(false);
    expect(engineSupportsApplyOnly(undefined)).toBe(false);
  });

  it('returns false when commands is missing', () => {
    expect(engineSupportsApplyOnly({} as EndstateCapabilitiesData)).toBe(false);
  });

  it('returns false when commands is the legacy string[] shape', () => {
    const caps = { commands: ['apply', 'verify'] } as unknown as EndstateCapabilitiesData;
    expect(engineSupportsApplyOnly(caps)).toBe(false);
  });

  it('returns false when apply flags do not include --only', () => {
    expect(
      engineSupportsApplyOnly(capsWithApplyFlags(['--manifest', '--dry-run', '--json'])),
    ).toBe(false);
  });

  it('returns true when apply flags include --only', () => {
    expect(
      engineSupportsApplyOnly(
        capsWithApplyFlags([
          '--manifest',
          '--dry-run',
          '--enable-restore',
          '--restore-filter',
          '--only',
          '--json',
          '--events',
        ]),
      ),
    ).toBe(true);
  });

  it('returns false when apply command entry is absent', () => {
    const caps = {
      commands: { verify: { supported: true, flags: ['--only'] } },
    } as unknown as EndstateCapabilitiesData;
    expect(engineSupportsApplyOnly(caps)).toBe(false);
  });
});

describe('engineSupportsApplyRestoreTarget', () => {
  it('activates only when apply advertises --restore-target', () => {
    expect(engineSupportsApplyRestoreTarget(capsWithApplyFlags(['--restore-target']))).toBe(true);
    expect(engineSupportsApplyRestoreTarget(capsWithApplyFlags(['--only']))).toBe(false);
    expect(engineSupportsApplyRestoreTarget(undefined)).toBe(false);
  });
});

describe('undoPreviewBlock', () => {
  const withRevertFlags = (flags: string[]) =>
    ({ commands: { revert: { supported: true, flags } } }) as unknown as EndstateCapabilitiesData;

  it('lets the preview start when the engine advertises revert --dry-run', () => {
    expect(undoPreviewBlock(withRevertFlags(['--dry-run']))).toBeNull();
  });

  it('says the engine is too old when the capabilities loaded without the flag', () => {
    expect(undoPreviewBlock(withRevertFlags(['--json']))).toMatch(/cannot preview an undo.*Update Endstate/);
  });

  it('says the capabilities could not be read, not that the version is too old, when there are none', () => {
    for (const missing of [null, undefined]) {
      const message = undoPreviewBlock(missing);
      expect(message).toMatch(/could not read what this version supports/);
      expect(message).toMatch(/Restart Endstate/);
      expect(message).not.toMatch(/cannot preview/);
    }
  });
});
