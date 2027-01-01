/** The saves without a password that lie beside a locked one. Endstate names them, and deletes none. */

import type { DiscoveredProfile } from '../file-discovery';
import { lockedAmong } from './locked-save';
import { DEFAULT_BUNDLE_EXTENSION } from './profile-extensions';
import { invoke } from './tauri-bridge';

const folderOf = (path: string) => path.replace(/[\\/][^\\/]*$/, '');
const SAVE = /\.(?:endstate|zip)$/i;

/** The newest of them, and how many more there are. Undefined when there is none, or when nobody can tell. */
export async function readableBeside(path: string, listed: readonly DiscoveredProfile[]): Promise<{ name: string; path: string; more: number } | undefined> {
  // The list is of the folder of Endstate. In another folder, only the file with the same name is known.
  const sameName = path.replace(/ \(locked\)(?=\.[^.\\/]+$)/i, '');
  const beside = listed.filter((one) => one.path !== path && SAVE.test(one.path) && folderOf(one.path) === folderOf(path))
    .sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).map((one) => one.path);
  const candidates = [...new Set([...beside, ...(sameName !== path && SAVE.test(sameName) ? [sameName] : [])])];
  try {
    const there = (await Promise.all(candidates.map(async (one) => ((await invoke<boolean>('check_file_exists', { path: one })) === true ? [one] : [])))).flat();
    const locked = new Set(await lockedAmong([path, ...there]));
    // Without this one in the answer, nobody looked, and a locked file would be called readable.
    if (!locked.has(path)) return undefined;
    const readable = there.filter((one) => !locked.has(one));
    if (readable.length === 0) return undefined;
    const name = readable[0].slice(folderOf(readable[0]).length + 1);
    return { name: name.toLowerCase().endsWith(DEFAULT_BUNDLE_EXTENSION) ? name.slice(0, -DEFAULT_BUNDLE_EXTENSION.length) : name, path: readable[0], more: readable.length - 1 };
  } catch {
    return undefined;
  }
}
