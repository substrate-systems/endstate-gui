import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askAboutSaves, discoverProfiles, forgetSaveFileAnswers } from '../file-discovery';
import { importProfile, type ImportInvoke, type ImportSource } from '../lib/dropped-profile-import';
import { deleteProfileFiles } from '../lib/profile-metadata';
import { invoke } from '../lib/tauri-bridge';

vi.mock('../lib/tauri-bridge', () => ({ invoke: vi.fn() }));

const FOLDER = '/saves';
const COPY = '.endstate-import-';
/** The bytes of an archive without an entry, and bytes that are no archive. */
const A_SAVE = [0x50, 0x4b, 0x05, 0x06, ...new Array<number>(18).fill(0)];
const OTHER_BYTES = [0x13, 0x37, 0xfe, 0x00, 0x42];

/** jsdom's `File` has no `arrayBuffer()` here, so this has the two fields that an import reads. */
function fileOf(bytes: number[], name: string): File {
  const data = new Uint8Array(bytes);
  return { name, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) } as unknown as File;
}

const nameOf = (path: unknown) => String(path).split('/').pop() ?? '';

/**
 * A folder of saves behind the native commands of the app. It keeps each command with what the app passed, apart from
 * the bytes of the file. A command that would read a file is none of its commands.
 */
function folderOfSaves(onDisk: Record<string, number[]>) {
  const sizes = new Map<string, number>();
  const done: Array<[string, Record<string, unknown>]> = [];
  let copies = 0;
  vi.mocked(invoke).mockImplementation(async (command: string, args?: Record<string, unknown>) => {
    const { data, ...passed } = args ?? {};
    done.push([command, passed]);
    const stage = (size: number) => {
      const copy = `${COPY}${++copies}.endstate`;
      sizes.set(copy, size);
      return `${FOLDER}/${copy}`;
    };
    switch (command) {
      case 'stage_save_file':
        return stage(onDisk[String(passed.sourcePath)].length);
      case 'stage_save_bytes':
        return stage(atob(String(data)).length);
      case 'keep_staged_save': {
        const copy = nameOf(passed.stagedPath);
        sizes.set(String(passed.fileName), sizes.get(copy) ?? 0);
        sizes.delete(copy);
        return `${FOLDER}/${String(passed.fileName)}`;
      }
      case 'discard_staged_save':
        sizes.delete(nameOf(passed.stagedPath));
        return null;
      case 'list_manifest_files':
        return {
          entries: [...sizes].filter(([name]) => !name.startsWith(COPY))
            .map(([name, size]) => ({ path: `${FOLDER}/${name}`, availability: 'local', metadataAvailable: false, size, modified: 1 })),
        };
      case 'delete_profile':
        sizes.delete(nameOf(passed.path));
        return null;
      default:
        throw new Error(`The app has no reason to call ${command} for a save file`);
    }
  });
  return { done, names: () => [...sizes.keys()] };
}

/** What the app does to the folder and asks the engine when a file is added, listed and deleted. */
async function stepsOf(source: (bytes: number[]) => ImportSource, bytes: number[], takes: boolean) {
  forgetSaveFileAnswers();
  const folder = folderOfSaves({ '/downloads/x.endstate': bytes });
  const asked: string[][] = [];
  // The stand-in engine answers by what the test says, not by what the file holds.
  const engine = {
    block: null,
    inspect: async (path: string) => {
      asked.push(['inspect', nameOf(path).replace(/\d+/, 'N')]);
      if (!takes) throw new Error('The stand-in engine does not take this file.');
    },
    validate: async (path: string) => {
      asked.push(['validate', nameOf(path)]);
      return { valid: true, errors: [] };
    },
  };

  const added = await importProfile(source(bytes), FOLDER, invoke as ImportInvoke, engine).catch(() => null);
  const list = await discoverProfiles(FOLDER);
  await askAboutSaves(list.saves, async () => engine, () => {}, () => true);
  const listed = list.profiles.map(({ name, path, problem }) => ({ name, path, problem }));
  if (added) await deleteProfileFiles(added, FOLDER);

  const done = folder.done.map(([command, passed]) => [command, JSON.stringify(passed).replace(/import-\d+/g, 'import-N')]);
  return { added, listed, done, asked, left: folder.names() };
}

describe('a save and other bytes with its ending', () => {
  beforeEach(() => vi.clearAllMocks());

  const ways: Array<[string, (bytes: number[]) => ImportSource]> = [
    ['a path', () => ({ path: '/downloads/x.endstate' })],
    ['bytes without a path', (bytes) => ({ file: fileOf(bytes, 'x.endstate') })],
  ];

  it.each(ways)('get the same file operations when the engine takes both, for %s', async (_way, source) => {
    const save = await stepsOf(source, A_SAVE, true);
    const other = await stepsOf(source, OTHER_BYTES, true);

    expect(other).toEqual(save);
    expect(save.added).toBe('/saves/x.endstate');
    expect(save.listed).toEqual([{ name: 'x.endstate', path: '/saves/x.endstate', problem: undefined }]);
    expect(save.done.map(([command]) => command)).toEqual([expect.stringMatching(/^stage_save_(file|bytes)$/), 'keep_staged_save', 'list_manifest_files', 'delete_profile']);
    expect(save.asked).toEqual([['inspect', '.endstate-import-N.endstate'], ['validate', 'x.endstate']]);
    expect(save.left).toEqual([]);
  });

  it.each(ways)('get the same file operations when the engine takes neither, for %s', async (_way, source) => {
    const save = await stepsOf(source, A_SAVE, false);
    const other = await stepsOf(source, OTHER_BYTES, false);

    expect(other).toEqual(save);
    expect(save.added).toBeNull();
    expect(save.done.map(([command]) => command)).toEqual([expect.stringMatching(/^stage_save_(file|bytes)$/), 'discard_staged_save', 'list_manifest_files']);
    expect(save.left).toEqual([]);
  });
});
