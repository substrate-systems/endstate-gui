import { beforeEach, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ invoke: vi.fn(), isTauriRuntime: vi.fn(() => true) }));
vi.mock('./tauri-bridge', () => host);
import { liesOnOwnDisk, refuseOwnFolder } from './own-disk';

/** A computer whose links lead from one place to another. The system knows only paths that are there. */
const computer = (cache: string, links: Record<string, string> = {}) => host.invoke.mockImplementation(async (command: string, { paths }: { paths: string[] } = { paths: [] }) => (
  command === 'get_capture_cache_directory' ? cache : paths.map((path) => links[path] ?? path)));
beforeEach(() => { host.invoke.mockReset(); host.isTauriRuntime.mockReturnValue(true); });

const WINDOWS = 'C:\\Users\\example\\AppData\\Local\\Endstate\\cache\\captures';
const LINUX = '/home/example/.cache/endstate/captures';
const MAC = '/Users/example/Library/Caches/endstate/captures';

it.each<[folder: string, cache: string, links: Record<string, string>, is: boolean]>([
  ['C:\\Users\\example\\Documents\\Endstate', WINDOWS, { 'C:\\Users\\example\\Documents': '\\\\?\\C:\\Users\\example\\Documents' }, true],
  ['C:\\Users\\example\\OneDrive\\Documents\\Endstate', WINDOWS, {}, false],
  // Windows moved the personal folder to another disk, and a junction led there.
  ['E:\\Documents\\Endstate', WINDOWS, {}, false],
  ['C:\\Users\\example\\Documents\\Endstate', WINDOWS, { 'C:\\Users\\example\\Documents': '\\\\?\\E:\\Documents' }, false],
  ['C:\\Users\\example\\Documents\\Endstate', WINDOWS, { 'C:\\Users\\example\\Documents\\Endstate': '\\\\?\\UNC\\server\\share\\Endstate' }, false],
  ['\\\\server\\share\\Endstate', WINDOWS, {}, false],
  ['/home/example/Documents/Endstate', LINUX, {}, true],
  ['/home/example/Documents/Endstate', LINUX, { '/home': '/var/home', '/home/example': '/var/home/example', '/home/example/Documents': '/var/home/example/Documents', [LINUX]: '/var/home/example/.cache/endstate/captures' }, true],
  ['/home/example/Documents/Endstate', LINUX, { '/home/example/Documents': '/home/example/Dropbox/Documents' }, false],
  ['/run/media/example/Stick/Endstate', LINUX, {}, false],
  ['/Users/example/Documents/Endstate', MAC, {}, true],
  ['/Users/example/Library/CloudStorage/GoogleDrive-example/My Drive', MAC, {}, false],
  ['/Users/example/Library/Mobile Documents/com~apple~CloudDocs/Endstate', MAC, {}, false],
])('says of %s whether it lies on the own disk', async (folder, cache, links, is) => {
  computer(cache, links);
  expect(await liesOnOwnDisk(folder)).toBe(is);
});

it('does not know it when the system does not answer', async () => {
  host.invoke.mockRejectedValue('no');
  expect(await liesOnOwnDisk('/home/example/Documents')).toBe(false);
  host.invoke.mockResolvedValue(null);
  expect(await liesOnOwnDisk('/home/example/Documents')).toBe(false);
});

it('refuses a place that Endstate empties, and asks nobody in a browser', async () => {
  host.invoke.mockRejectedValueOnce('Endstate empties this folder when it starts. Choose another folder for your copy');
  await expect(refuseOwnFolder('/cache/a.endstate')).rejects.toThrow('Endstate empties this folder');
  host.isTauriRuntime.mockReturnValue(false);
  host.invoke.mockClear();
  await refuseOwnFolder('/cache/a.endstate');
  expect(host.invoke).not.toHaveBeenCalled();
});
