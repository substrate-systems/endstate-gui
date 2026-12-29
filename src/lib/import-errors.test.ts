import { describe, it, expect } from 'vitest';
import { EngineTooOld, SaveRefused } from './dropped-profile-import';
import { friendlyImportError, savesElsewhereMessage, unsupportedProfileFilesMessage } from './import-errors';

describe('file names in import messages', () => {
  it('quotes a file name, so that it cannot read as part of the sentence', () => {
    const name = 'work\n\u202Esetup.zip';
    expect(friendlyImportError(name, new Error('413 Payload Too Large'))).toMatch(/^“work setup\.zip” is too large to open here\./);
    expect(friendlyImportError(name, new Error(''))).toBe("“work setup.zip” can’t be opened. Please try again.");
    expect(friendlyImportError(name, new Error('Zip file does not exist'))).toBe("“work setup.zip” can’t be opened: Zip file does not exist");
    expect(unsupportedProfileFilesMessage(['notes.txt', name])).toBe('“notes.txt”, “work setup.zip” are not saves, so nothing was opened.');
    expect(unsupportedProfileFilesMessage([name])).toBe('“work setup.zip” is not a save, so nothing was opened.');
  });

  it('says what to do with saves that the app got as an address', () => {
    expect(savesElsewhereMessage(['work.endstate'])).toBe('“work.endstate” is in a place that Endstate cannot open. Copy it to a folder on this computer, then open it.');
    expect(savesElsewhereMessage(['a.endstate', 'b.endstate'])).toBe('“a.endstate”, “b.endstate” are in a place that Endstate cannot open. Copy them to a folder on this computer, then open them.');
  });
});

describe('friendlyImportError', () => {
  it('maps a bridge 413 (oversize bundle) to friendly copy without raw jargon', () => {
    // This is exactly what the dev HTTP bridge throws when a large capture zip
    // exceeds axum's body limit — the reproduced silent-import failure.
    const err = new Error('HTTP bridge error: 413 Payload Too Large');
    const msg = friendlyImportError('large-capture.zip', err);

    expect(msg).toContain('large-capture.zip');
    expect(msg).toMatch(/too large/i);
    // No transport/HTTP jargon leaks through.
    expect(msg).not.toMatch(/413/);
    expect(msg).not.toMatch(/payload too large/i);
    expect(msg).not.toMatch(/http bridge/i);
  });

  it('maps the axum "length limit exceeded" body error to oversize copy', () => {
    const err = new Error('Failed to buffer the request body: length limit exceeded');
    const msg = friendlyImportError('bundle.zip', err);

    expect(msg).toMatch(/too large/i);
    expect(msg).not.toMatch(/length limit exceeded/i);
    expect(msg).not.toMatch(/buffer the request body/i);
  });

  it('never surfaces raw Tauri invoke jargon', () => {
    const err = new Error(
      "Tauri invoke failed for 'stage_save_bytes': something internal",
    );
    const msg = friendlyImportError('setup.zip', err);

    expect(msg).toContain('setup.zip');
    expect(msg).not.toMatch(/tauri invoke failed/i);
    expect(msg).not.toMatch(/stage_save_bytes/i);
  });

  it('shows a short, clean engine message when one is available', () => {
    const err = new Error('Zip file does not exist');
    const msg = friendlyImportError('missing.zip', err);

    expect(msg).toContain('missing.zip');
    expect(msg).toContain('Zip file does not exist');
  });

  it('falls back to generic copy for multi-line or oversized blobs', () => {
    const err = new Error('line one\nline two\nstack trace...');
    const msg = friendlyImportError('weird.zip', err);

    expect(msg).toContain('weird.zip');
    expect(msg).not.toContain('\n');
    expect(msg).toMatch(/damaged|unexpected format/i);
  });

  it('surfaces the real reason hidden behind the Tauri invoke wrapper', () => {
    // Regression: the bridge wraps every backend error, and treating the whole
    // string as jargon threw the reason away with the wrapper. A stale
    // payloadRoot rule rejected every bundle captured by engine 2.27.5 and all
    // the user ever saw was "Please try again".
    const err = new Error(
      "Tauri invoke failed for 'stage_save_file': legacyConfigLanes[0].payloadRoot " +
        '"configs/inkscape-03d562e8" must be a single directory under configs/',
    );
    const msg = friendlyImportError('endstate-capture.zip', err);

    expect(msg).toContain('endstate-capture.zip');
    expect(msg).toContain('payloadRoot');
    expect(msg).toContain('configs/inkscape-03d562e8');
    // The wrapper itself still never leaks.
    expect(msg).not.toMatch(/tauri invoke failed/i);
    expect(msg).not.toMatch(/stage_save_file/i);
    expect(msg).not.toContain('\n');
  });

  it('stays generic when the wrapper hides nothing useful', () => {
    const err = new Error("Tauri invoke failed for 'stage_save_file': ");
    const msg = friendlyImportError('setup.zip', err);

    expect(msg).toMatch(/please try again/i);
    expect(msg).not.toMatch(/tauri invoke failed/i);
  });

  it('stays generic when the unwrapped message is itself transport plumbing', () => {
    const err = new Error(
      "Tauri invoke failed for 'stage_save_file': Tauri listen failed for 'endstate://event'",
    );
    const msg = friendlyImportError('setup.zip', err);

    expect(msg).toMatch(/please try again/i);
    expect(msg).not.toMatch(/tauri listen failed/i);
  });

  it('still reports oversize when the 413 arrives wrapped', () => {
    const err = new Error(
      "Tauri invoke failed for 'stage_save_bytes': HTTP bridge error: 413 Payload Too Large",
    );
    const msg = friendlyImportError('big.zip', err);

    expect(msg).toMatch(/too large/i);
    expect(msg).not.toMatch(/413/);
    expect(msg).not.toMatch(/tauri invoke failed/i);
  });

  it('handles non-Error throwables (string / unknown)', () => {
    expect(friendlyImportError('a.zip', 'boom')).toContain('a.zip');
    expect(friendlyImportError('b.zip', undefined)).toContain('b.zip');
    expect(friendlyImportError('c.zip', { weird: true })).toContain('c.zip');
  });
});

// The words are those of a stand-in engine: the app shows whatever its engine says.
describe('a save file that the engine refuses', () => {
  it('shows the message and the advice of the engine after the name', () => {
    const refused = new SaveRefused('The stand-in engine does not take this file.', 'Give the stand-in engine another file.');
    expect(friendlyImportError('capture.endstate', refused)).toBe("“capture.endstate” can’t be opened: The stand-in engine does not take this file. Give the stand-in engine another file.");
  });

  it('shows the words of the engine whole, also when they are longer than the app lets other words be', () => {
    const folder = `/home/me/${'state/'.repeat(40)}folder`;
    const long = new SaveRefused(`The stand-in engine does not take this file. It names “${'n'.repeat(260)}”.`, `Free some space on the disk with the folder ${folder}, then try again.`);
    expect(friendlyImportError('capture.endstate', long)).toBe(
      `“capture.endstate” can’t be opened: The stand-in engine does not take this file. It names “${'n'.repeat(260)}”. Free some space on the disk with the folder ${folder}, then try again.`,
    );
  });

  it('shows the advice of the engine whole, also when it names a command', () => {
    const refused = new SaveRefused('The stand-in engine does not take this file.', 'Run `stand-in check FILE` and give it another file.');
    expect(friendlyImportError('capture.endstate', refused)).toBe("“capture.endstate” can’t be opened: The stand-in engine does not take this file. Run `stand-in check FILE` and give it another file.");
  });

  it('shows the message alone when the engine gave no advice', () => {
    expect(friendlyImportError('capture.zip', new SaveRefused('The stand-in engine cannot read this file.'))).toBe("“capture.zip” can’t be opened: The stand-in engine cannot read this file.");
  });

  it('keeps each of the engine\'s words on one line', () => {
    expect(friendlyImportError('capture.zip', new SaveRefused('Line one\nline two', 'Then\nthis.'))).toBe("“capture.zip” can’t be opened: Line one line two Then this.");
  });

  it('keeps its limit of length for words that are not the engine\'s', () => {
    const long = `Failed to keep the imported save: ${'x'.repeat(220)}`;
    expect(friendlyImportError('capture.endstate', new Error(long))).toBe("“capture.endstate” can’t be opened. It may be damaged. Pick another copy of it.");
    expect(friendlyImportError('capture.endstate', new Error('Command failed with exit code 3'))).toBe("“capture.endstate” can’t be opened: Command failed with exit code 3");
    expect(friendlyImportError('capture.endstate', new Error("Tauri invoke failed for 'stage_save_file': Failed to copy the save: No space left on device (os error 28)"))).toBe("“capture.endstate” can’t be opened: Failed to copy the save: No space left on device");
  });
});

describe('an engine that is too old for save files', () => {
  it.each([
    'The engine of Endstate is too old for save files. Update Endstate.',
    'The engine that you chose in Settings is too old for save files. Update it, or choose the bundled one in Settings.',
  ])('says only that: %s', (sentence) => {
    expect(friendlyImportError('capture.endstate', new EngineTooOld(sentence))).toBe(sentence);
  });
});
