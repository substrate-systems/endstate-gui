import { describe, it, expect, vi, beforeEach } from 'vitest';

const streamingMock = vi.fn();
vi.mock('../streaming-runner', () => ({
  runEndstateStreaming: (...args: unknown[]) => streamingMock(...args),
}));

const onceMock = vi.fn();
vi.mock('./engine-exec', async (original) => ({ ...(await original<object>()), runEndstateOnce: (...args: unknown[]) => onceMock(...args) }));

const refuseMock = vi.fn(async (_path: string) => {});
vi.mock('./own-disk', () => ({ refuseOwnFolder: (path: string) => refuseMock(path) }));

import { accountDelete, backupDelete, backupDeleteVersion, backupList, backupPull, backupPush, backupStatus } from './backup-bridge';
import type { AppSettings } from '../settings';

const SETTINGS = {} as AppSettings;

beforeEach(() => {
  streamingMock.mockReset();
});

function pushCliArgs(): string[] {
  return streamingMock.mock.calls[0][2] as string[];
}

describe('backupPush --if-changed', () => {
  it('appends --if-changed when ifChanged is set', async () => {
    streamingMock.mockResolvedValue({
      envelope: { success: true, data: { backupId: 'b1', versionId: 'v1' } },
      exitCode: 0,
    });
    await backupPush(SETTINGS, { profile: 'C:\\p.json', ifChanged: true });
    expect(pushCliArgs()).toContain('--if-changed');
  });

  it('omits --if-changed by default', async () => {
    streamingMock.mockResolvedValue({
      envelope: { success: true, data: { backupId: 'b1', versionId: 'v1' } },
      exitCode: 0,
    });
    await backupPush(SETTINGS, { profile: 'C:\\p.json' });
    expect(pushCliArgs()).not.toContain('--if-changed');
  });

  it('returns a skipped/unchanged result without throwing', async () => {
    streamingMock.mockResolvedValue({
      envelope: { success: true, data: { backupId: 'b1', skipped: true } },
      exitCode: 0,
    });
    const data = await backupPush(SETTINGS, { profile: 'C:\\p.json', ifChanged: true });
    expect(data.skipped).toBe(true);
    expect(data.versionId).toBeUndefined();
  });
});

describe('the commands that share a login', () => {
  it('run one after the other, also after one that failed', async () => {
    const ends: Array<(how: unknown) => void> = [];
    onceMock.mockImplementation(() => new Promise((resolve) => ends.push(resolve)));
    const [status, list, again] = [backupStatus(SETTINGS), backupList(SETTINGS), backupStatus(SETTINGS)];
    await vi.waitFor(() => expect(onceMock).toHaveBeenCalledTimes(1));
    ends[0]({ success: false, error: { kind: 'invoke_failed', message: 'No answer' } });
    await expect(status).rejects.toThrow('No answer');
    await vi.waitFor(() => expect(onceMock).toHaveBeenCalledTimes(2));
    expect(onceMock.mock.calls.map(([, , args]) => args[0])).toEqual(['status', 'list']);
    ends[1]({ success: true, envelope: { success: true, data: { backups: [] } } });
    await expect(list).resolves.toEqual({ backups: [] });
    await vi.waitFor(() => expect(onceMock).toHaveBeenCalledTimes(3));
    ends[2]({ success: true, envelope: { success: true, data: { signedIn: false } } });
    await again;
  });
});

describe('a save that still comes to this computer', () => {
  it.each([['here', true], ['broken off', false]])('is not deleted until the download has ended, %s', async (_, arrives) => {
    let end = (_answer: unknown) => {};
    streamingMock.mockReturnValue(new Promise((resolve) => { end = resolve; }));
    onceMock.mockReset().mockResolvedValue({ success: true, envelope: { success: true, data: { backupId: 'b1', deleted: true } } });
    const download = backupPull(SETTINGS, { backupId: 'b1', to: 'C:\\saves\\studio' });

    await expect(backupDelete(SETTINGS, { backupId: 'b1' })).rejects.toThrow('It still comes to this computer');
    await expect(backupDeleteVersion(SETTINGS, { backupId: 'b1', versionId: 'v1' })).rejects.toThrow('It still comes to this computer');
    // The account takes all online saves with it.
    await expect(accountDelete(SETTINGS)).rejects.toThrow('An online save still comes to this computer. Delete the account after that.');
    expect(onceMock).not.toHaveBeenCalled();
    await backupDelete(SETTINGS, { backupId: 'b2' });
    expect(onceMock).toHaveBeenCalledTimes(1);

    end(arrives ? { envelope: { success: true, data: { backupId: 'b1' } }, exitCode: 0 } : { exitCode: 1 });
    if (arrives) await download; else await expect(download).rejects.toThrow();
    await backupDelete(SETTINGS, { backupId: 'b1' });
    await accountDelete(SETTINGS);
    expect(onceMock).toHaveBeenCalledTimes(3);
  });
});

describe('backupPull', () => {
  it('does not start for a place that Endstate empties', async () => {
    refuseMock.mockRejectedValueOnce(new Error('Endstate empties this folder when it starts.'));
    await expect(backupPull(SETTINGS, { backupId: 'b9', to: '/cache/captures/studio' })).rejects.toThrow('Endstate empties this folder');
    expect(refuseMock).toHaveBeenLastCalledWith('/cache/captures/studio');
    expect(streamingMock).not.toHaveBeenCalled();
  });
});
