/** Whether two paths lead to one file, also when they are written in two ways or a link is between them. */

import type { HostOs } from './host-os';
import { joinLocalPath } from './local-path';
import { profilePathKey } from './profile-import';
import { invoke } from './tauri-bridge';

const fileName = (path: string) => path.replace(/^.*[\\/]/, '');
const folderOf = (path: string) => path.replace(/[\\/][^\\/]*$/, '');

/** Windows gives a path without its links in a longer form. */
export const withoutLongForm = (path: string) => path.replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\/, '');

/** Windows and macOS keep one file under a name in large and in small letters, and macOS also under both forms of an accent. */
function keyOf(path: string, os: HostOs | null): string {
  const key = profilePathKey(withoutLongForm(path));
  return os === 'linux' ? key : key.normalize('NFC').toLowerCase();
}

/**
 * Whether `path` leads to one of `files`. A file that is not there yet has no links, so its folder is asked too. When the
 * system cannot say where a path leads, only the words of the paths count.
 */
export async function isOneOf(path: string, files: ReadonlyArray<string | null | undefined>, os: HostOs | null): Promise<boolean> {
  const all = [path, ...files.filter((file): file is string => !!file)];
  if (all.length === 1) return false;
  const asked = [...all, ...all.map(folderOf)];
  const answer = await invoke<unknown>('real_paths', { paths: asked }).catch(() => null);
  const real = (at: number): string => (Array.isArray(answer) && typeof answer[at] === 'string' && answer[at] ? answer[at] : asked[at]);
  const [mine, ...others] = all.map((one, i) => new Set([one, real(i), joinLocalPath(real(all.length + i), fileName(one))].map((way) => keyOf(way, os))));
  return others.some((other) => [...other].some((key) => mine.has(key)));
}
