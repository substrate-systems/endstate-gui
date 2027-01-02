/** What the place of a file means: whether it is on the own disk of this computer, and whether Endstate empties it. */

import { isOnOwnDisk } from './save-name';
import { withoutLongForm } from './same-file';
import { invoke, isTauriRuntime } from './tauri-bridge';

/**
 * Whether a folder is known to lie on the own disk, also when a link or a junction leads elsewhere. False also when the
 * app cannot tell. It compares with the folder of captures, which is always local: Windows can move the personal folders
 * to another drive. A path alone does not say that a service copies an ordinary folder.
 */
export async function liesOnOwnDisk(folder: string): Promise<boolean> {
  try {
    const own = await invoke<string>('get_capture_cache_directory');
    // A folder that is not there yet leads nowhere, so each folder above it is asked where it leads.
    const cuts = [...folder.matchAll(/[\\/]+/g)].map(({ index }) => index).filter((at) => at > 0 && !folder.startsWith('\\\\'));
    const above = [folder, ...cuts.map((at) => folder.slice(0, at)).filter((one) => !/^[A-Za-z]:$/.test(one))];
    const [realOwn, ...real] = (await invoke<string[]>('real_paths', { paths: [own, ...above] })).map(withoutLongForm);
    const ways = [folder, ...above.map((one, at) => real[at] + folder.slice(one.length))];
    return ways.every((way) => isOnOwnDisk(`${way}/`, own) || isOnOwnDisk(`${way}/`, realOwn));
  } catch {
    return false;
  }
}

/**
 * Rejects for a file in a folder that Endstate empties. The engine knows none of these, so this goes before each of its
 * runs that writes to a chosen place.
 */
export async function refuseOwnFolder(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('refuse_own_cache', { path });
  } catch (error) {
    throw error instanceof Error ? error : new Error(String(error));
  }
}
