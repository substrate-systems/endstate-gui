import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const saves = vi.hoisted(() => ({ openLockedSave: vi.fn(), leaveOpenedSave: vi.fn() }));
vi.mock('./opened-saves', () => saves);

import { loadSettings } from '../settings';
import { failureOf, LockedSaveFailed } from './locked-save';
import { useLockedOpening, useLockedWork } from './use-locked-save';

const SAVE = { name: 'work.endstate', path: '/opened/work.endstate' };
const onOpened = vi.fn();
const opening = () => renderHook(() => useLockedOpening(loadSettings(), onOpened)).result;

beforeEach(() => { onOpened.mockReset(); saves.openLockedSave.mockReset().mockResolvedValue(SAVE); saves.leaveOpenedSave.mockReset().mockResolvedValue(undefined); });

describe('opening a file with a password', () => {
  it('goes from a wrong password to the right one', async () => {
    const shown = opening();
    act(() => shown.current.ask('C:\\mail\\work (locked).endstate'));
    expect(shown.current).toMatchObject({ file: { name: 'work (locked).endstate' }, work: { phase: 'asks' } });
    saves.openLockedSave.mockRejectedValueOnce(new LockedSaveFailed(failureOf('wrong-password', '')));
    await act(() => shown.current.open('not the one'));
    expect(shown.current.work).toMatchObject({ phase: 'failed', failure: { kind: 'wrong-password' } });
    expect(onOpened).not.toHaveBeenCalled();
    await act(() => shown.current.open('seven quiet lamps'));
    expect(onOpened).toHaveBeenCalledWith(SAVE);
    expect(shown.current).toMatchObject({ file: null, work: { phase: 'asks' } });
    expect(JSON.stringify(shown.current)).not.toContain('quiet');
  });

  it('shows nothing of a save that opens after the person left, and removes it', async () => {
    const shown = opening();
    act(() => shown.current.ask('/mail/work.endstate'));
    let end = (_: typeof SAVE) => {};
    saves.openLockedSave.mockReturnValueOnce(new Promise((resolve) => { end = resolve; }));
    let done: Promise<unknown> = Promise.resolve();
    act(() => { done = shown.current.open('seven quiet lamps'); });
    expect(shown.current.work.phase).toBe('working');
    act(() => shown.current.ask(null));
    await act(async () => { end(SAVE); await done; });
    expect(onOpened).not.toHaveBeenCalled();
    expect(saves.leaveOpenedSave).toHaveBeenCalledWith(SAVE.path);
    expect(shown.current).toMatchObject({ file: null, work: { phase: 'asks' } });
  });

  it('opens a second file at once while the first one still opens, and nobody sees the first', async () => {
    const shown = opening();
    act(() => shown.current.ask('/mail/first.endstate'));
    let end = (_: typeof SAVE) => {};
    saves.openLockedSave.mockReturnValueOnce(new Promise((resolve) => { end = resolve; }));
    let done: Promise<unknown> = Promise.resolve();
    act(() => { done = shown.current.open('seven quiet lamps'); });
    act(() => shown.current.ask('/mail/second.endstate'));
    const second = { name: 'second.endstate', path: '/opened/second.endstate' };
    saves.openLockedSave.mockResolvedValueOnce(second);
    await act(() => shown.current.open('another invented one'));
    expect(onOpened.mock.calls).toEqual([[second]]);
    await act(async () => { end(SAVE); await done; });
    expect(onOpened).toHaveBeenCalledOnce();
    expect(saves.leaveOpenedSave.mock.calls).toEqual([[SAVE.path]]);
  });

  it('asks the engine nothing without a file', async () => {
    const shown = opening();
    await act(() => shown.current.open('seven quiet lamps'));
    expect(saves.openLockedSave).not.toHaveBeenCalled();
  });
});

it('begins no second work beside the first, and shows a fault as one', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { result } = renderHook(() => useLockedWork<string>());
  let end = (_: string) => {};
  let first: Promise<unknown> = Promise.resolve();
  act(() => { first = result.current.run(() => new Promise<string>((resolve) => { end = resolve; })); });
  const second = vi.fn();
  expect(await result.current.run(second)).toBeNull();
  expect(second).not.toHaveBeenCalled();
  await act(async () => { end('saved'); await first; });
  expect(result.current.work).toEqual({ phase: 'done', result: 'saved' });
  await act(() => result.current.run(async () => { throw new Error('x'); }));
  expect(result.current.work).toMatchObject({ phase: 'failed', failure: { kind: 'other', isDraft: true } });
});
