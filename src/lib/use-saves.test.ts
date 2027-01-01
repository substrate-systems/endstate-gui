import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings } from '../settings';
import { computerState } from './computer-state';
import { stepProblem } from './save-words';
import { noteSave, useSaveNote, useSaveSteps } from './use-saves';

const globals = window as any;
const settings = {} as AppSettings;
afterEach(() => { delete globals.__ENDSTATE_MOCK_ENGINE__; vi.restoreAllMocks(); });

function engine(envelope: unknown) {
  const run = vi.fn(async (..._: unknown[]) => ({ exitCode: 0, envelope }));
  globals.__ENDSTATE_MOCK_ENGINE__ = { runEndstateStreaming: run };
  return run;
}

describe('the note after a save by hand', () => {
  it('names the file, and has nothing to say when it is kept', async () => {
    const run = engine({ success: true, data: { kept: { id: 'a', newest: true } }, error: null });
    const before = computerState().changes;
    await expect(noteSave(settings, 'C:/saves/mine.endstate')).resolves.toEqual({ lines: [] });
    expect(run.mock.calls[0].slice(1, 3)).toEqual(['saves', ['keep', '--from', 'C:/saves/mine.endstate']]);
    expect(computerState().changes).toBe(before + 2);
  });

  it.each<[string, unknown, string]>([
    ['the engine cannot write', { success: true, data: { kept: { status: 'failed', reason: 'write_failed' } }, error: null }, ''],
    ['the engine says no', { success: false, data: null, error: { code: 'SCHEMA_INCOMPATIBLE', message: 'A newer Endstate made the list.', remediation: 'Update Endstate, then try again.' } }, ' A newer Endstate made the list. Update Endstate, then try again.'],
    ['the answer has another shape', { success: true, data: {}, error: null }, ' Endstate cannot read the answer of its engine.'],
    ['no answer comes', null, ' The engine gave no answer.'],
  ])('never says that the file was not saved when %s', async (_, envelope, why) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    engine(envelope);
    await expect(noteSave(settings, 'a.endstate')).resolves.toMatchObject({ lines: [`Your file is saved, but Endstate could not note it for “Manage this computer”.${why}`] });
  });
});

it('keeps what the engine said of the newest save, also when its answer for an earlier one at the same place comes later', async () => {
  const answers: Array<(envelope: unknown) => void> = [];
  globals.__ENDSTATE_MOCK_ENGINE__ = { runEndstateStreaming: () => new Promise((resolve) => { answers.push((envelope) => resolve({ exitCode: 0, envelope })); }) };
  const kept = { success: true, data: { kept: { id: 'a', newest: true } }, error: null };
  const lost = { success: true, data: { kept: { status: 'failed', reason: 'write_failed' } }, error: null };
  const { result } = renderHook(() => useSaveNote());
  act(() => result.current.begin(settings, 'a.endstate', true));
  act(() => result.current.begin(settings, 'a.endstate', true));
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  await act(async () => answers[1](kept));
  expect(result.current.note).toEqual({ path: 'a.endstate', lines: [] });
  await act(async () => answers[0](lost));
  expect(result.current.note).toEqual({ path: 'a.endstate', lines: [] });

  // A save that the engine does not hear of takes the words of the earlier one away.
  act(() => result.current.begin(settings, 'a.endstate', false));
  expect(result.current.note).toBeNull();
});

it('says that a file cannot be used, and why, when the engine refuses it', async () => {
  const message = 'A restore would refuse the file as a whole, so it was not kept: the entry "example" has no place.';
  engine({ success: false, data: null, error: { code: 'MANIFEST_VALIDATION_ERROR', message, remediation: 'Save this computer again, and keep that file.', detail: { path: 'a.endstate' } } });
  await expect(noteSave(settings, 'a.endstate')).resolves
    .toMatchObject({ lines: [`This save can't be used for “Manage this computer”. The saves there stay as they are. ${message} Save this computer again, and keep that file.`] });
});

it('gives the words of the system apart from the sentence for the person', async () => {
  engine({ success: false, data: null, error: { code: 'MANIFEST_WRITE_FAILED', message: 'Endstate could not write its copies of the saves.', remediation: 'Check the free space on the disk, then try again.', detail: { reason: 'write_failed', error: 'write saves.json: no space left on device' } } });
  const { lines, cause } = await noteSave(settings, 'a.endstate');
  expect(lines).toEqual(['Your file is saved, but Endstate could not note it for “Manage this computer”. Endstate could not finish its copy of the save. Check the free space on the disk, then try again.']);
  expect(cause).toBe('write saves.json: no space left on device');
});

it.each([
  ['a restore would refuse the save', 'Nothing has changed. A restore would refuse the new save as a whole. Save this computer again.', 'the entry "notes" is outside the save'],
  ['the disk is full', 'Nothing has changed. Check the free space on the disk, then try again.', 'write saves.json: no space left on device'],
])('says what stopped a save, and not that it could not be written: %s', async (_, remediation, error) => {
  engine({ success: false, data: null, error: { code: 'MANIFEST_WRITE_FAILED', message: 'Endstate could not write its copies of the saves.', remediation, detail: { reason: 'write_failed', error } } });
  const { result } = renderHook(() => useSaveSteps(settings));
  await act(async () => { await result.current.save(); });
  const says = stepProblem(result.current.step, new Date());
  expect(says).toBe(`Your changes were not saved: Endstate could not finish its copy of the save. ${remediation} The cause: ${error}.`);
});

it('does one thing at a time with the saves', async () => {
  const run = engine({ success: true, data: { status: 'unchanged' }, error: null });
  const { result } = renderHook(() => useSaveSteps(settings));
  await act(async () => { await Promise.all([result.current.save(), result.current.save(), result.current.undo({ id: 'a', kind: 'answer' })]); });
  expect(run).toHaveBeenCalledTimes(1);
  await act(async () => { await result.current.save(); });
  expect(run).toHaveBeenCalledTimes(2);
});
