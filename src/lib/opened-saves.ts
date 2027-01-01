/**
 * The readable saves that came out of a file with a password. Each has a folder of its own in the app's local data, with
 * the logs of its runs. The folder goes when the person leaves the save, or at the next start. After a setup began it
 * stays, because a setup can keep links into it. Then only the person removes it.
 */

import type { DiscoveredProfile } from '../file-discovery';
import type { AppSettings } from '../settings';
import { isBelow } from './cloud-save';
import { failureOf, LockedSaveFailed, unlockInto } from './locked-save';
import { invoke } from './tauri-bridge';

interface Opened {
  folder: string;
  /** A setup began, so the folder stays. */
  kept: boolean;
  /** How many runs use it now. */
  runs: number;
  /** The person left it while a run used it. */
  left: boolean;
}

let opened: Opened[] = [];

const openedOf = (path: string) => opened.find(({ folder }) => path === folder || isBelow(path, folder));

/** The folder of the opened save that this file is in, or undefined for an ordinary save. The logs of its runs go there. */
export const openedFolderOf = (path: string): string | undefined => openedOf(path)?.folder;

/** Where readable saves are that a setup used. The person can remove them. */
export const readableCopies = (): string[] => opened.filter(({ kept }) => kept).map(({ folder }) => folder);

/**
 * Opens a file with a password. The save is readable in its own folder after this. When that did not work, no readable
 * copy is left, or the error names its place.
 */
export async function openLockedSave(settings: AppSettings, from: string, password: string): Promise<DiscoveredProfile> {
  const folder = await invoke<string>('make_opened_save_folder');
  const entry: Opened = { folder, kept: false, runs: 0, left: false };
  opened.push(entry);
  try {
    const path = await unlockInto(settings, from, folder, password);
    return { name: path.slice(folder.length + 1), path, availability: 'local' };
  } catch (err) {
    const isGone = await remove(entry, false).catch(() => false);
    if (!(err instanceof LockedSaveFailed)) throw err;
    const { failure } = err;
    const why = failure.because ?? failure;
    // The engine writes into this folder alone, so nothing is left once it is gone.
    const places = isGone ? [] : failure.places ?? (why.kind === 'no-memory' ? [folder] : []);
    throw new LockedSaveFailed(places.length > 0 ? failureOf('readable-copy-left', '', { places, because: why }) : why);
  }
}

/**
 * Goes before the first run that changes this computer, and the run does not start when this rejects: without the mark,
 * the next start of the app deletes what the setup links to.
 */
export async function keepForSetup(path: string): Promise<void> {
  const entry = openedOf(path);
  if (!entry || entry.kept) return;
  await invoke('keep_opened_save_folder', { folder: entry.folder });
  entry.kept = true;
}

/** Runs something that reads the opened save. Its folder is not removed in that time. */
export async function whileOpenedSaveRuns<T>(path: string, run: () => Promise<T>): Promise<T> {
  const entry = openedOf(path);
  if (!entry) return run();
  entry.runs += 1;
  try {
    return await run();
  } finally {
    entry.runs -= 1;
    if (entry.left) await leaveOpenedSave(path);
  }
}

/** The person is done with this save. Its folder goes when no setup began, at the end of the run that uses it now. */
export async function leaveOpenedSave(path: string): Promise<void> {
  const entry = openedOf(path);
  if (!entry || entry.kept) return;
  entry.left = true;
  if (entry.runs > 0) return;
  // The next start of the app tries it again.
  await remove(entry, false).catch((err) => console.warn('[opened-saves] The folder of an opened save stays until the next start:', err));
}

/** Removes a readable save for good, also after a setup. It rejects while a run uses it, and when the folder stays. */
export async function removeReadableCopy(folder: string): Promise<void> {
  const entry = opened.find((one) => one.folder === folder);
  if (!entry) return;
  if (entry.runs > 0) throw new Error('A setup uses this copy now. Wait until it ends.');
  await remove(entry, true);
}

async function remove(entry: Opened, afterSetup: boolean): Promise<boolean> {
  const isGone = await invoke<boolean>('remove_opened_save_folder', { folder: entry.folder, afterSetup });
  if (isGone) opened = opened.filter((one) => one !== entry);
  return isGone;
}

/** Removes what the last run of the app left, and finds the copies that a setup used. `failed`: readable copies that could not be removed. */
export async function cleanOpenedSaves(): Promise<{ failed: string[] }> {
  const left = await invoke<{ kept: string[]; failed: string[] } | null>('clean_opened_saves');
  for (const folder of left?.kept ?? []) {
    if (!openedFolderOf(folder)) opened.push({ folder, kept: true, runs: 0, left: false });
  }
  return { failed: left?.failed ?? [] };
}
