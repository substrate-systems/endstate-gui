import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isOneOf } from './same-file';

const host = vi.hoisted(() => ({ real: null as ((path: string) => string) | null }));
vi.mock('./tauri-bridge', () => ({
  invoke: vi.fn(async (_command: string, { paths }: { paths: string[] }) => {
    if (!host.real) throw new Error('the system does not answer');
    return paths.map(host.real);
  }),
}));

const USED = '/saves/desk.endstate';

describe('one file', () => {
  beforeEach(() => { host.real = (path) => path; });

  it('is known by the same words, and another name is another file', async () => {
    expect(await isOneOf(USED, [null, USED], 'linux')).toBe(true);
    expect(await isOneOf('/saves/desk-2.endstate', [USED], 'linux')).toBe(false);
    expect(await isOneOf(USED, [null, undefined], 'linux')).toBe(false);
  });

  it.each([['windows', true], ['darwin', true], [null, true], ['linux', false]] as const)('has a name in large and in small letters on %s: %s', async (os, isSame) => {
    expect(await isOneOf('/Saves/Desk.endstate', [USED], os)).toBe(isSame);
  });

  it('is known in each form of a Windows path', async () => {
    const used = 'C:\\Saves\\desk.endstate';
    for (const path of ['c:\\saves\\DESK.endstate', 'C:/Saves/desk.endstate', '\\\\?\\C:\\Saves\\desk.endstate']) expect(await isOneOf(path, [used], 'windows')).toBe(true);
    expect(await isOneOf('\\\\?\\UNC\\box\\saves\\desk.endstate', ['\\\\box\\saves\\desk.endstate'], 'windows')).toBe(true);
  });

  it('is known with both forms of an accent on macOS', async () => {
    expect(await isOneOf('/saves/caf\u00e9.endstate', ['/saves/cafe\u0301.endstate'], 'darwin')).toBe(true);
  });

  it('is known through a link, whichever of the two is the link', async () => {
    host.real = (path) => (path === '/desktop/link.endstate' ? USED : path);
    expect(await isOneOf('/desktop/link.endstate', [USED], 'linux')).toBe(true);
    expect(await isOneOf(USED, ['/desktop/link.endstate'], 'linux')).toBe(true);
  });

  it('is known through a folder that is a link, also while the file is not there', async () => {
    host.real = (path) => (path === '/linked' ? '/saves' : path);
    expect(await isOneOf('/linked/desk.endstate', [USED], 'linux')).toBe(true);
    expect(await isOneOf('/linked/other.endstate', [USED], 'linux')).toBe(false);
  });

  it('is known by its words alone when the system does not answer', async () => {
    host.real = null;
    expect(await isOneOf(USED, [USED], 'linux')).toBe(true);
    expect(await isOneOf('/linked/desk.endstate', [USED], 'linux')).toBe(false);
  });
});
