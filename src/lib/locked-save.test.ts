import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSettings } from '../settings';
import type { EndstateCapabilitiesData } from '../types';
import { canLock, isLockedFile, lockBlock, lockedAmong, lockedName, LockedSaveFailed, lockSave, lockSaveOver, passwordChecks, unlockedName, unlockInto } from './locked-save';

const PASSWORD = 'seven quiet lamps, invented';
const settings = loadSettings();
const invoke = vi.fn();
const both = { commands: { lock: { supported: true }, unlock: { supported: true } } } as unknown as EndstateCapabilitiesData;
const only = (command: string) => ({ commands: { [command]: { supported: true } } }) as unknown as EndstateCapabilitiesData;

const said = (error: object | null, data: object | null = null) => ({
  stdout: JSON.stringify({ schemaVersion: '1.0', cliVersion: 'test', command: 'lock', runId: 'r', timestampUtc: '2026-01-01T00:00:00Z', success: !error, data, error }), stderr: '', exitCode: error ? 1 : 0,
});

beforeEach(() => {
  invoke.mockReset();
  Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
  Object.defineProperty(window, '__TAURI__', { configurable: true, value: { core: { invoke } } });
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const name of ['__TAURI_INTERNALS__', '__TAURI__']) Reflect.deleteProperty(window, name);
});

const failed = async (work: Promise<unknown>) => {
  const err = await work.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(LockedSaveFailed);
  return (err as LockedSaveFailed).failure;
};

describe('what the engine can do', () => {
  it('needs both commands', () => {
    expect([both, only('lock'), only('unlock'), null].map(canLock)).toEqual([true, false, false, false]);
  });
  it('says what to update', () => {
    expect(lockBlock(both, false)).toBeNull();
    expect(lockBlock(only('lock'), false)).toBe('This save is locked, and this Endstate is too old to open it');
    expect(lockBlock(only('lock'), true)).toMatch(/engine that you chose in Settings/);
    expect(lockBlock(null, false)).toMatch(/Restart Endstate/);
  });
});

describe('a locked file', () => {
  it('is known by its first line', async () => {
    // This test browser has no `Blob.text`.
    const file = (text: string, name: string) => ({ name, slice: (from: number, to: number) => ({ text: async () => text.slice(from, to) }) }) as unknown as File;
    expect(await isLockedFile(file('age-encryption.org/v1\n-> scrypt', 'photo.jpg'))).toBe(true);
    for (const text of ['PK', '', 'age-encryption.org/v1', 'age-encryption.org/v12\n']) expect(await isLockedFile(file(text, 'x (locked).endstate'))).toBe(false);
  });
  it('takes nothing from a host that does not know the question', async () => {
    invoke.mockRejectedValueOnce(new Error('unknown command')).mockResolvedValueOnce(null).mockResolvedValueOnce(['/a', '/other']);
    expect([await lockedAmong(['/a']), await lockedAmong(['/a']), await lockedAmong(['/a']), await lockedAmong([])]).toEqual([[], [], ['/a'], []]);
    expect(invoke).toHaveBeenCalledTimes(3);
  });
  it('has a name that says it', () => {
    expect(['my-computer', 'my-computer.endstate', 'my-computer (locked).endstate'].map(lockedName)).toEqual(Array(3).fill('my-computer (locked).endstate'));
  });
  it('is the only one that has such a name', () => {
    expect(['my-computer', 'my-computer (locked)', 'my-computer (Locked).endstate', 'my (locked) computer'].map(unlockedName)).toEqual(['my-computer', 'my-computer', 'my-computer', 'my (locked) computer']);
  });
});

describe('a new password', () => {
  it.each([
    ['', '', { longEnough: false, isText: true, same: false, ready: false }],
    ['elevenchars', 'elevenchars', { longEnough: false, same: true, ready: false }],
    ['twelve chars', 'twelve char', { longEnough: true, same: false, ready: false }],
    ['twelve chars', 'twelve chars', { longEnough: true, same: true, ready: true }],
    [' eleven char', 'eleven char', { longEnough: true, same: false }],
    ['twelve\tchars', 'twelve\tchars', { isText: false, ready: false }],
    ['\uFEFFtwelve chars', '\uFEFFtwelve chars', { isText: false, ready: false }],
    // Eleven letters, of which one is typed as two marks.
    ['e\u0301levenchars', '\u00e9levenchars', { longEnough: false, same: true }],
    ['\u{1F511}'.repeat(6), '\u{1F511}'.repeat(6), { longEnough: false }],
    ['a'.repeat(4096), 'a'.repeat(4096), { fits: false, ready: false }],
  ])('%j and %j', (first, second, expected) => {
    expect(passwordChecks(first, second)).toMatchObject(expected);
  });
});

describe('locking and opening', () => {
  it('sends the password on the standard input alone, with its spaces', async () => {
    invoke.mockResolvedValue(said(null, { lockedSave: '/stick/a (locked).endstate' }));
    await lockSave(settings, '/cache/capture.endstate', '/stick/a (locked).endstate', ` ${PASSWORD} `);
    expect(invoke).toHaveBeenCalledOnce();
    const [command, sent] = invoke.mock.calls[0];
    expect(command).toBe('endstate_exec');
    expect(sent.args).toEqual(['lock', '--json', '--from', '/cache/capture.endstate', '--out', '/stick/a (locked).endstate']);
    expect(sent.stdinInput).toBe(` ${PASSWORD} \n`);
  });

  describe('over a file that the person wants to replace', () => {
    const OLD = 'C:\\saves\\a (locked).endstate';
    const over = () => lockSaveOver(settings, '/cache/capture.endstate', OLD, PASSWORD);
    const sent = (name: string) => invoke.mock.calls.filter(([command]) => command === name).map(([, args]) => args);

    it('locks to a new name beside it, and only then puts the new file in its place', async () => {
      invoke.mockImplementation(async (command: string) => (command === 'endstate_exec' ? said(null, {}) : null));
      await over();
      expect(invoke.mock.calls.map(([command]) => command)).toEqual(['endstate_exec', 'replace_with_locked']);
      const beside = sent('endstate_exec')[0].args.at(-1);
      // The engine takes no other ending, and the rename has to stay in one folder. `is_random_id` in ending.rs knows
      // the name by this form, and a person who types the same words has another one.
      expect(beside).toMatch(/^C:\\saves\\Endstate locks [0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.endstate$/);
      expect(beside).not.toBe(OLD);
      expect(sent('replace_with_locked')).toEqual([{ newPath: beside, oldPath: OLD }]);
    });

    it('does not touch the old file when the lock fails', async () => {
      invoke.mockResolvedValue(said({ code: 'MANIFEST_WRITE_FAILED', message: 'x' }));
      await failed(over());
      expect(sent('replace_with_locked')).toEqual([]);
    });

    it('fails when the new file cannot take the place', async () => {
      invoke.mockImplementation(async (command: string) => { if (command !== 'endstate_exec') throw new Error('Could not replace the file: x (os error 32)'); return said(null, {}); });
      await expect(over()).rejects.toThrow('os error 32');
    });
  });

  it.each([
    ['/stick/a (locked).endstate', '/opened/a.endstate'],
    ['/mail/photo.jpg', '/opened/photo.jpg.endstate'],
    ['C:\\mail\\a.endstate', '/opened/a.endstate'],
    ['/mail/(locked).endstate', '/opened/(locked).endstate'],
    ['/mail/con.endstate', '/opened/save.endstate'],
  ])('opens %s as %s', async (from, out) => {
    invoke.mockResolvedValue(said(null, { readableCopy: out }));
    expect(await unlockInto(settings, from, '/opened', PASSWORD)).toBe(out);
    expect(invoke.mock.calls[0][1].args).toEqual(['unlock', '--json', '--from', from, '--out', out]);
  });

  it.each([
    ['SAVE_PASSWORD_WRONG', {}, 'wrong-password', /^This password does not open the save\./, false],
    ['SAVE_PASSWORD_MISSING', {}, 'no-password', /^No password came in\.$/, false],
    ['SAVE_PASSWORD_TOO_SHORT', {}, 'password-too-short', /^Said\. Advice\.$/, true],
    ['SAVE_PASSWORD_NOT_TEXT', {}, 'password-not-text', /Said/, true],
    ['SAVE_PASSWORD_NOT_HIDDEN', {}, 'other', /Said/, true],
    ['SAVE_OUTPUT_EXISTS', {}, 'name-taken', /Said/, true],
    ['SAVE_LOCKED', {}, 'already-locked', /Said/, true],
    ['SAVE_NOT_LOCKED', {}, 'not-locked', /Said/, true],
    ['SAVE_COST_TOO_HIGH', {}, 'too-costly', /Said/, true],
    ['SAVE_STOPPED', {}, 'stopped', /Said/, true],
    ['SAVE_PASSWORD_NOT_HIDDEN', {}, 'other', /Said/, true],
    ['MANIFEST_PARSE_ERROR', { reason: 'damaged' }, 'damaged', /damaged or incomplete/, false],
    ['MANIFEST_PARSE_ERROR', { reason: 'locked_with_key' }, 'locked-with-key', /Said/, true],
    ['MANIFEST_PARSE_ERROR', { reason: 'not_a_save' }, 'not-a-save', /Said/, true],
    ['MANIFEST_PARSE_ERROR', {}, 'other', /Said/, true],
    ['MANIFEST_NOT_FOUND', {}, 'not-found', /Said/, true],
    ['MANIFEST_WRITE_FAILED', { error: 'write x: no space left on device' }, 'no-space', /Said/, true],
    ['MANIFEST_WRITE_FAILED', { error: 'write x: There is not enough space on the disk.' }, 'no-space', /Said/, true],
    ['MANIFEST_WRITE_FAILED', { error: 'write x: input/output error' }, 'not-written', /Said/, true],
    ['PERMISSION_DENIED', {}, 'no-permission', /Said/, true],
    ['A_NEW_CODE', {}, 'other', /Said/, true],
  ])('%s %j is %s', async (code, detail, kind, text, isDraft) => {
    invoke.mockResolvedValue(said({ code, message: 'Said.', remediation: 'Advice.', detail }));
    const failure = await failed(lockSave(settings, '/a', '/b', PASSWORD));
    expect(failure).toMatchObject({ kind, isDraft });
    expect(failure.text).toMatch(text);
  });

  it('names each place of a readable copy, and what ended the work', async () => {
    invoke.mockResolvedValue(said({ code: 'SAVE_READABLE_COPY_LEFT', message: 'Said.', detail: { paths: ['/disk/x.tmp', 7], reason: { code: 'MANIFEST_WRITE_FAILED', message: 'Said.', detail: { error: 'disk quota exceeded' } } } }));
    expect(await failed(unlockInto(settings, '/a', '/disk', PASSWORD))).toMatchObject({
      kind: 'readable-copy-left', text: 'Connect the disk again and delete this file.', places: ['/disk/x.tmp'], because: { kind: 'no-space' },
    });
  });

  it('knows an engine that ended without an answer from one that never started', async () => {
    const ended = (stderr: string, exitCode: number) => invoke.mockResolvedValueOnce({ stdout: '', stderr, exitCode });
    ended('', -1);
    expect(await failed(lockSave(settings, '/a', '/b', PASSWORD))).toMatchObject({ kind: 'no-answer', isDraft: false });
    ended('If this run or the computer is cut off now, a readable copy of the save can stay at /disk/a. b/.endstate-unlock-0.tmp. Delete it then.\n', 137);
    expect(await failed(unlockInto(settings, '/a', '/disk', PASSWORD))).toMatchObject({ kind: 'readable-copy-left', places: ['/disk/a. b/.endstate-unlock-0.tmp'], because: { kind: 'no-answer' } });
    ended('', 0);
    expect(await failed(lockSave(settings, '/a', '/b', PASSWORD))).toMatchObject({ kind: 'no-engine' });
    invoke.mockRejectedValueOnce(new Error('ENOENT: no engine'));
    expect(await failed(lockSave(settings, '/a', '/b', PASSWORD))).toMatchObject({ kind: 'no-engine' });
  });
});

describe('the password', () => {
  it('is in no log, no store, no address, no state and no error, however the call ends', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    const { computerState } = await import('./computer-state');
    const answers = [
      () => Promise.resolve(said(null, {})),
      () => Promise.resolve(said({ code: 'SAVE_PASSWORD_WRONG', message: 'Said.' })),
      () => Promise.resolve({ stdout: 'no envelope', stderr: '', exitCode: 2 }),
      () => Promise.reject(new Error('IPC failed')),
    ];
    const errors: unknown[] = [];
    for (const answer of answers) {
      invoke.mockImplementationOnce(answer);
      await lockSave(settings, '/a', '/b', PASSWORD).catch((err: LockedSaveFailed) => errors.push(err.message, err.stack, err.failure));
    }
    expect(invoke.mock.calls.map(([, sent]) => sent.stdinInput)).toEqual(Array(4).fill(`${PASSWORD}\n`));
    const kept = JSON.stringify([
      logs.map((log) => log.mock.calls.map((call) => call.map(String))), errors, { ...localStorage }, { ...sessionStorage }, window.location.href, computerState(),
      invoke.mock.calls.map(([command, { stdinInput: _password, ...rest }]) => [command, rest]),
    ]);
    expect(errors).toHaveLength(9);
    expect(kept).not.toContain('quiet lamps');
  });
});
