import { describe, expect, it } from 'vitest';
import { EngineEnvelopeError } from './engine-envelope-error';
import { failureOf, LockedSaveFailed } from './locked-save';
import { NAME_IN_USE, saveFailure } from './save-failure';

const ofSystem = (words: string) => new Error(`Tauri invoke failed for 'copy_file': ${words}`);

describe('why a save was not written', () => {
  it.each([
    ['Failed to copy the save: Es steht nicht genug Speicherplatz auf dem Datenträger zur Verfügung. (os error 112)', 'Your file was not saved', true],
    ['Failed to copy the save: No space left on device (os error 28)', 'Your file was not saved', true],
    ['Failed to create destination directory: Access is denied. (os error 5)', 'Your file was not saved', true],
    ['Failed to copy the save: Permission denied (os error 13)', 'Your file was not saved', true],
    ['Failed to copy the save: The device is not ready. (os error 21)', 'Your file was not saved', false],
  ])('comes from the number of the system: %s', (words, title, elsewhere) => {
    const failure = saveFailure(ofSystem(words));
    expect(failure).toMatchObject({ title, elsewhere });
    expect(failure.message).not.toMatch(/os error|copy_file|Failed to|Speicherplatz/);
  });

  it('says that the disk is full, and that another place helps', () => {
    expect(saveFailure(ofSystem('No space left on device (os error 28)'))).toMatchObject({ message: 'The disk is full. Make room on it, or choose another place. Nothing is lost', elsewhere: true });
  });

  it('has no words of the system when its number is not known', () => {
    expect(saveFailure(ofSystem('Failed to copy /home/example/x: strange (os error 4711)')).message).toBe('The file could not be saved. Nothing on this computer changed');
    expect(saveFailure('odd').message).toBe('odd');
  });

  it('starts with a new look when what the save was made from is gone', () => {
    expect(saveFailure(ofSystem('Source file does not exist: C:\\cache\\one.endstate'))).toMatchObject({ changed: true, message: expect.not.stringContaining('cache') });
  });

  it('says why a copy cannot go into the folder that each start empties, and that another place helps', () => {
    expect(saveFailure(ofSystem('Endstate empties this folder when it starts. Choose another folder for your copy')))
      .toMatchObject({ message: 'Endstate empties this folder when it starts. Choose another folder for your copy', elsewhere: true });
  });

  it('keeps the message of the engine and of this app', () => {
    expect(saveFailure(new EngineEnvelopeError({ code: 'CAPTURE_FAILED', message: 'Winget did not answer.' } as never)).message).toBe('Winget did not answer.');
    expect(saveFailure(new Error(NAME_IN_USE))).toMatchObject({ message: 'Scheduled checks use this file. Choose another name for this save.', renames: true });
  });
});

describe('why a file was not locked', () => {
  const lock = (...of: Parameters<typeof failureOf>) => saveFailure(new LockedSaveFailed(failureOf(...of)));
  it('offers the file without a password only when memory is what is missing', () => {
    expect(lock('no-answer', '')).toMatchObject({ title: 'Your file was not saved', message: 'It stopped before the file was locked. Often there was too little free memory. Close other programs and try again', locks: true });
    for (const kind of ['no-space', 'no-permission', 'not-found', 'other'] as const) expect(lock(kind, 'x').locks).toBeUndefined();
  });
  it('says the other reasons in the words of each save', () => {
    expect(lock('no-space', 'x')).toMatchObject({ message: expect.stringMatching(/^The disk is full/), elsewhere: true });
    expect(lock('no-permission', 'x')).toMatchObject({ message: expect.stringMatching(/can’t write to this folder/), elsewhere: true });
    expect(lock('not-found', 'x')).toMatchObject({ changed: true });
    expect(lock('other', 'The engine says so.').message).toBe('The engine says so');
  });
});
