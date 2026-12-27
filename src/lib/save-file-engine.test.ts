import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveRefused } from './dropped-profile-import';
import { runEndstateOnce } from './engine-exec';
import { saveFileEngine } from './save-file-engine';
import type { AppSettings } from '../settings';
import type { EndstateCapabilitiesData } from '../types';

vi.mock('./engine-exec', () => ({ runEndstateOnce: vi.fn() }));

const settings = { engineMode: 'bundled' } as AppSettings;
const own = { engineMode: 'path' } as AppSettings;
const able = { features: { profileArchives: true } } as EndstateCapabilitiesData;
const SAVE = '/Setups/.endstate-import-7-0.endstate';

const answers = (data: unknown) => vi.mocked(runEndstateOnce).mockResolvedValue({ success: true, envelope: { success: true, data, error: null }, stdout: '', stderr: '', exitCode: 0 } as never);
const refuses = (error: Record<string, unknown>) => vi.mocked(runEndstateOnce).mockResolvedValue({
  success: false, error: { kind: 'command_failed', message: String(error.message) }, envelope: { success: false, data: null, error }, exitCode: 1,
} as never);
const fails = (message: string) => vi.mocked(runEndstateOnce).mockResolvedValue({ success: false, error: { kind: 'command_failed', message }, exitCode: 3 } as never);

describe('saveFileEngine', () => {
  beforeEach(() => vi.clearAllMocks());

  it('says whether the engine takes a save file, by whose engine it is', () => {
    expect(saveFileEngine(settings, able).block).toBeNull();
    expect(saveFileEngine(settings, {}).block).toBe('The engine of Endstate is too old for save files. Update Endstate.');
    expect(saveFileEngine(own, {}).block).toBe('The engine that you chose in Settings is too old for save files. Update it, or choose the bundled one in Settings.');
    expect(saveFileEngine(settings, null).block).toBe('Endstate could not read what its engine can do. Restart Endstate and try again.');
  });

  it('gives the path of the file to profile inspect and reads nothing of the answer', async () => {
    answers({ anything: 'at all' });
    await expect(saveFileEngine(settings, able).inspect(SAVE)).resolves.toBeUndefined();
    expect(vi.mocked(runEndstateOnce).mock.calls).toEqual([[settings, 'profile', ['inspect', SAVE]]]);
  });

  it('gives back the message and the advice of the engine when it refuses the file, and nothing else of its answer', async () => {
    refuses({ code: 'MANIFEST_PARSE_ERROR', message: 'The stand-in engine does not take this file.', remediation: 'Give the stand-in engine another file.', detail: { folder: '/state/unpacked/7' } });
    const refused = await saveFileEngine(settings, able).inspect(SAVE).catch((err: unknown) => err);
    expect(refused).toBeInstanceOf(SaveRefused);
    expect(refused).toMatchObject({ message: 'The stand-in engine does not take this file.', advice: 'Give the stand-in engine another file.' });
    expect(JSON.stringify({ ...(refused as SaveRefused), message: (refused as SaveRefused).message })).not.toContain('unpacked');
  });

  it('says what stopped the engine when it gave no answer, as words that are not the engine\'s', async () => {
    fails('Command failed with exit code 3');
    const stopped = await saveFileEngine(settings, able).inspect(SAVE).catch((err: unknown) => err);
    expect(stopped).toMatchObject({ message: 'The engine gave no answer.' });
    expect(stopped).not.toBeInstanceOf(SaveRefused);
  });

  it('gives the path of a listed file to profile validate, and takes its yes', async () => {
    answers({ valid: true, errors: [], summary: { appCount: 3, hasRestore: true, hasVerify: false } });
    await expect(saveFileEngine(settings, able).validate('/Setups/work.endstate')).resolves.toEqual({ valid: true, errors: [] });
    expect(vi.mocked(runEndstateOnce).mock.calls).toEqual([[settings, 'profile', ['validate', '/Setups/work.endstate']]]);
  });

  it('takes the messages of a no from profile validate', async () => {
    answers({ valid: false, errors: [{ code: 'MANIFEST_PARSE_ERROR', message: 'The stand-in engine does not take this file.' }, { code: 'X', message: 7 }] });
    await expect(saveFileEngine(settings, able).validate('/Setups/work.endstate')).resolves.toEqual({
      valid: false, errors: [{ code: 'MANIFEST_PARSE_ERROR', message: 'The stand-in engine does not take this file.' }],
    });
  });

  it('takes a refusal of the whole command as a no with its message', async () => {
    refuses({ code: 'BUNDLE_TOO_LARGE', message: 'This save is larger than Endstate reads.', remediation: 'Make a new save.' });
    await expect(saveFileEngine(settings, able).validate('/Setups/work.endstate')).resolves.toEqual({
      valid: false, errors: [{ code: 'BUNDLE_TOO_LARGE', message: 'This save is larger than Endstate reads.' }],
    });
  });

  it('has no answer when the engine gave none, or one without a yes or a no', async () => {
    fails('Command failed with exit code 3');
    await expect(saveFileEngine(settings, able).validate('/Setups/work.endstate')).rejects.toThrow();
    answers({ errors: [] });
    await expect(saveFileEngine(settings, able).validate('/Setups/work.endstate')).rejects.toThrow();
    answers(null);
    await expect(saveFileEngine(settings, able).validate('/Setups/work.endstate')).rejects.toThrow();
    answers({ valid: false, errors: [{ code: 'X' }] });
    await expect(saveFileEngine(settings, able).validate('/Setups/work.endstate')).rejects.toMatchObject({ name: 'AnswerShapeError' });
  });
});
