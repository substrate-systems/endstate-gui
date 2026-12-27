import { describe, it, expect } from 'vitest';
import {
  manifestEntriesWord,
  saveBlock,
  saveFileBlock,
  undoPreviewBlock,
} from './apply-capabilities';
import { capabilitiesOf } from '../test/fake-setup-engine';
import type { EndstateCapabilitiesData } from '../types';

describe('manifestEntriesWord', () => {
  it('is the word of an engine that can say what a run does, and keep to it', () => {
    expect(manifestEntriesWord(capabilitiesOf())).toBe('_manifest');
  });

  it('refuses an engine whose plan or apply alone lists the rows left out', () => {
    for (const older of ['plan', 'apply'] as const) {
      const caps = capabilitiesOf();
      (caps as unknown as { commands: Record<string, { flags: string[] }> }).commands[older].flags = ['--only', '--restore-filter', '--expect-manifest-hash'];
      expect(() => manifestEntriesWord(caps), older).toThrow('Setting up needs a newer engine. Update the app, then try again.');
    }
  });

  it('refuses an older engine, and one that nobody could read', () => {
    for (const old of [capabilitiesOf({ lacks: ['--show-left-out'] }), capabilitiesOf({ lacks: ['--expect-manifest-hash'] }), capabilitiesOf({ features: {} }), {} as EndstateCapabilitiesData]) {
      expect(() => manifestEntriesWord(old)).toThrow('Setting up needs a newer engine. Update the app, then try again.');
    }
    for (const missing of [null, undefined]) expect(() => manifestEntriesWord(missing)).toThrow('Endstate could not read what its engine can do. Restart the app, then try again.');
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

describe('saveBlock', () => {
  const caps = (captureNames?: boolean) => ({ features: { captureNames } }) as EndstateCapabilitiesData;

  it('lets an engine look that says how to find an app again', () => {
    expect(saveBlock(caps(true), false)).toBeNull();
    expect(saveBlock(caps(true), true)).toBeNull();
  });

  it('says what to update, by whose engine it is', () => {
    expect(saveBlock(caps(), false)).toBe('The engine of Endstate is too old for this screen. Update Endstate.');
    expect(saveBlock(caps(), true)).toBe('The engine that you chose in Settings is too old for this screen. Update it, or choose the bundled one in Settings.');
    expect(saveBlock({} as EndstateCapabilitiesData, true)).toMatch(/too old/);
  });

  it('says that the capabilities could not be read when there are none', () => {
    expect(saveBlock(null, false)).toMatch(/could not read what its engine can do/);
    expect(saveBlock(undefined, true)).not.toMatch(/too old/);
  });
});

describe('saveFileBlock', () => {
  const caps = (profileArchives?: boolean) => ({ features: { profileArchives } }) as EndstateCapabilitiesData;

  it('lets an engine take a save file that says it reads one as its archive', () => {
    expect(saveFileBlock(caps(true), false)).toBeNull();
    expect(saveFileBlock(caps(true), true)).toBeNull();
  });

  it('says what to update, by whose engine it is', () => {
    for (const older of [caps(), caps(false), {} as EndstateCapabilitiesData]) {
      expect(saveFileBlock(older, false)).toBe('The engine of Endstate is too old for save files. Update Endstate.');
      expect(saveFileBlock(older, true)).toBe('The engine that you chose in Settings is too old for save files. Update it, or choose the bundled one in Settings.');
    }
  });

  it('says that the capabilities could not be read when there are none', () => {
    expect(saveFileBlock(null, false)).toBe('Endstate could not read what its engine can do. Restart Endstate and try again.');
    expect(saveFileBlock(undefined, true)).not.toMatch(/too old/);
  });
});
