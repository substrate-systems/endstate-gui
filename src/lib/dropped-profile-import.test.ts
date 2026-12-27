import { describe, it, expect, vi } from 'vitest';
import { EngineTooOld, SaveRefused, fileToBase64, importProfile, type SaveFileEngine } from './dropped-profile-import';

/**
 * jsdom's `File` in this environment does not implement `arrayBuffer()` / `text()`,
 * so build a minimal File-like stub that does. Only the fields the import
 * functions touch (`name`, `arrayBuffer`, `text`) are provided.
 */
function makeFile(bytes: number[] | string, name: string): File {
  const data =
    typeof bytes === 'string' ? new TextEncoder().encode(bytes) : new Uint8Array(bytes);
  return {
    name,
    arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    text: async () => new TextDecoder().decode(data),
  } as unknown as File;
}

const COPY = '/profiles/.endstate-import-7-0.endstate';
const STORED = '/profiles/capture.endstate';

/** The native commands of an import, as a folder that holds the copy and then the save. */
function nativeImport() {
  return vi.fn(async (command: string) => {
    if (command === 'stage_save_file' || command === 'stage_save_bytes') return COPY;
    if (command === 'keep_staged_save') return STORED;
    if (command === 'discard_staged_save') return '';
    return '/profiles/setup.jsonc';
  });
}

const accepts = (): SaveFileEngine => ({ block: null, inspect: vi.fn(async () => {}) });
const commandsOf = (invoke: ReturnType<typeof nativeImport>) => invoke.mock.calls.map(([command]) => command);

describe('importProfile, a save file', () => {
  it('copies the file, gives the copy to the engine, and then gives it its name', async () => {
    const invoke = nativeImport();
    const engine = accepts();

    const stored = await importProfile({ path: 'C:\\Downloads\\capture.endstate' }, '/profiles', invoke, engine);

    expect(stored).toBe(STORED);
    expect(invoke.mock.calls).toEqual([
      ['stage_save_file', { sourcePath: 'C:\\Downloads\\capture.endstate', profilesDir: '/profiles' }],
      ['keep_staged_save', { stagedPath: COPY, fileName: 'capture.endstate', profilesDir: '/profiles' }],
    ]);
    expect(engine.inspect).toHaveBeenCalledTimes(1);
    expect(engine.inspect).toHaveBeenCalledWith(COPY);
    // The engine has answered before the copy gets its name.
    expect(vi.mocked(engine.inspect).mock.invocationCallOrder[0]).toBeLessThan(invoke.mock.invocationCallOrder[1]);
  });

  it.each(['backup.zip', 'Capture.ENDSTATE', 'old.ZIP'])('takes %s the same way', async (name) => {
    const invoke = nativeImport();
    await importProfile({ path: `/home/me/${name}` }, '/profiles', invoke, accepts());
    expect(commandsOf(invoke)).toEqual(['stage_save_file', 'keep_staged_save']);
  });

  it('sends the bytes of a file that has no path, and goes on in the same steps', async () => {
    const invoke = nativeImport();
    const engine = accepts();
    const file = makeFile([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00], 'capture.endstate');

    const stored = await importProfile({ file }, '/profiles', invoke, engine);

    expect(stored).toBe(STORED);
    expect(invoke.mock.calls).toEqual([
      ['stage_save_bytes', { data: btoa(String.fromCharCode(0x50, 0x4b, 0x03, 0x04, 0xff, 0x00)), fileName: 'capture.endstate', profilesDir: '/profiles' }],
      ['keep_staged_save', { stagedPath: COPY, fileName: 'capture.endstate', profilesDir: '/profiles' }],
    ]);
    expect(engine.inspect).toHaveBeenCalledWith(COPY);
  });

  it('removes the copy when the engine refuses it, and keeps the words of the engine', async () => {
    const invoke = nativeImport();
    const refusal = new SaveRefused('The stand-in engine does not take this file.', 'Give the stand-in engine another file.');
    const engine: SaveFileEngine = { block: null, inspect: vi.fn(async () => { throw refusal; }) };

    await expect(importProfile({ path: '/home/me/capture.endstate' }, '/profiles', invoke, engine)).rejects.toBe(refusal);

    expect(invoke.mock.calls).toEqual([
      ['stage_save_file', { sourcePath: '/home/me/capture.endstate', profilesDir: '/profiles' }],
      ['discard_staged_save', { stagedPath: COPY, profilesDir: '/profiles' }],
    ]);
  });

  it('removes the copy when it cannot get its name', async () => {
    const invoke = nativeImport();
    invoke.mockImplementation(async (command: string) => {
      if (command === 'keep_staged_save') throw new Error('The system refused the change.');
      return COPY;
    });

    await expect(importProfile({ path: '/home/me/capture.endstate' }, '/profiles', invoke, accepts())).rejects.toThrow('The system refused the change.');

    expect(commandsOf(invoke)).toEqual(['stage_save_file', 'keep_staged_save', 'discard_staged_save']);
  });

  it.each([
    'The engine of Endstate is too old for save files. Update Endstate.',
    'The engine that you chose in Settings is too old for save files. Update it, or choose the bundled one in Settings.',
    'Endstate could not read what its engine can do. Restart Endstate and try again.',
  ])('writes nothing with an engine that cannot take a save file: %s', async (block) => {
    const engine: SaveFileEngine = { block, inspect: vi.fn(async () => {}) };
    for (const source of [{ path: '/home/me/capture.endstate' }, { file: makeFile([1, 2, 3], 'capture.zip') }]) {
      const invoke = nativeImport();
      const refused = await importProfile(source, '/profiles', invoke, engine).catch((err: unknown) => err);
      expect(refused).toBeInstanceOf(EngineTooOld);
      expect((refused as Error).message).toBe(block);
      expect(invoke).not.toHaveBeenCalled();
    }
    expect(engine.inspect).not.toHaveBeenCalled();
  });

  it('does the same for a save and for other bytes with that ending', async () => {
    const steps = async (bytes: number[]) => {
      const invoke = nativeImport();
      await importProfile({ file: makeFile(bytes, 'x.endstate') }, '/profiles', invoke, accepts());
      return invoke.mock.calls.map((call: unknown[]) => [call[0], Object.keys((call[1] as object | undefined) ?? {})]);
    };
    expect(await steps([0x13, 0x37, 0xfe, 0x00, 0x42])).toEqual(await steps([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]));
  });
});

describe('importProfile, a plain setup file', () => {
  it('gives a path to import_profile and asks the engine nothing', async () => {
    const invoke = nativeImport();
    const engine = accepts();

    await importProfile({ path: '/home/me/profile.jsonc' }, '/profiles', invoke, engine);

    expect(invoke.mock.calls).toEqual([['import_profile', { sourcePath: '/home/me/profile.jsonc', profilesDir: '/profiles' }]]);
    expect(engine.inspect).not.toHaveBeenCalled();
  });

  it('gives the text of a file without a path to import_profile_text', async () => {
    const invoke = nativeImport();
    const content = '{ "version": 1, "apps": [] }';

    await importProfile({ file: makeFile(content, 'setup.jsonc') }, 'C:\\profiles', invoke, accepts());

    expect(invoke.mock.calls).toEqual([['import_profile_text', { content, fileName: 'setup.jsonc', profilesDir: 'C:\\profiles' }]]);
  });

  it('is not held back by an engine that cannot take a save file', async () => {
    const invoke = nativeImport();
    const engine: SaveFileEngine = { block: 'The engine of Endstate is too old for save files. Update Endstate.', inspect: vi.fn(async () => {}) };
    await importProfile({ path: '/home/me/profile.json5' }, '/profiles', invoke, engine);
    expect(commandsOf(invoke)).toEqual(['import_profile']);
  });

  it('waits for the engine only for a save file', async () => {
    const engine = accepts();
    const whenKnown = vi.fn(async () => engine);

    await importProfile({ path: '/home/me/profile.jsonc' }, '/profiles', nativeImport(), whenKnown);
    await importProfile({ file: makeFile('{}', 'setup.jsonc') }, '/profiles', nativeImport(), whenKnown);
    expect(await importProfile({ file: makeFile('hello', 'notes.txt') }, '/profiles', nativeImport(), whenKnown)).toBeNull();
    expect(whenKnown).not.toHaveBeenCalled();

    const invoke = nativeImport();
    expect(await importProfile({ path: '/home/me/capture.endstate' }, '/profiles', invoke, whenKnown)).toBe(STORED);
    expect(whenKnown).toHaveBeenCalledTimes(1);
    expect(engine.inspect).toHaveBeenCalledWith(COPY);
    expect(commandsOf(invoke)).toEqual(['stage_save_file', 'keep_staged_save']);
  });

  it('returns null for a file without a path that is no setup', async () => {
    const invoke = nativeImport();
    expect(await importProfile({ file: makeFile('hello', 'notes.txt') }, '/profiles', invoke, accepts())).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('fileToBase64', () => {
  it('round-trips arbitrary binary bytes', async () => {
    const bytes = [0x00, 0x01, 0x7f, 0x80, 0xff, 0x50, 0x4b];
    const b64 = await fileToBase64(makeFile(bytes, 'x.zip'));
    const decoded = atob(b64);
    expect(Array.from(decoded, (c) => c.charCodeAt(0))).toEqual(bytes);
  });
});
