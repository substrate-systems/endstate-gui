/**
 * The readable saves that came out of a file with a password. Each has a folder of its own in the app's local data, with
 * the logs of its runs. The folder goes when the person leaves the save or closes the app (ending.rs), or after a crash
 * at the next start. After a setup began it stays: another try after a setup that was cut off uses it without the
 * password, and a later save can need it after a setup with settings of Home Manager. Then only the person removes it.
 */

import { useSyncExternalStore } from 'react';
import type { DiscoveredProfile } from '../file-discovery';
import type { AppSettings } from '../settings';
import { isBelow } from './cloud-save';
import { failureOf, LockedSaveFailed, unlockInto } from './locked-save';
import { invoke } from './tauri-bridge';

interface Opened {
  folder: string;
  /** The file with the password. Absent after a start of the app, until a run in the folder names it. */
  lockedFile?: string;
  /** A setup began, so the folder stays. */
  kept: boolean;
  /** How many runs use it now. */
  runs: number;
  /** The person left it while a run used it. */
  left: boolean;
  /** Endstate could not remove it. */
  isStuck?: boolean;
}

/** A readable save that the person can remove. */
export interface ReadableCopy {
  folder: string;
  /** Endstate could not remove it, so the person has to. */
  isStuck: boolean;
}

let opened: Opened[] = [];
/** The ones that the person removed, so that a page that still shows their setup can ask for the password. */
const removed: Opened[] = [];
let copies: readonly ReadableCopy[] = [];
const listeners = new Set<() => void>();

/** Tells the screens when the copies are others than before. A copy that a setup uses now is not among them. */
function tell() {
  const next = opened.filter(({ kept, isStuck, runs }) => (kept || isStuck) && runs === 0).map(({ folder, isStuck }) => ({ folder, isStuck: !!isStuck }));
  if (JSON.stringify(next) === JSON.stringify(copies)) return;
  copies = next;
  listeners.forEach((listener) => listener());
}

/** The readable saves that stay until the person removes them, for as long as a screen shows them. */
export const useReadableCopies = (): readonly ReadableCopy[] => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => copies);

const openedOf = (path: string) => opened.find(({ folder }) => path === folder || isBelow(path, folder));

/** The folder of the opened save that this file is in, or undefined for an ordinary save. The logs of its runs go there. */
export const openedFolderOf = (path: string): string | undefined => openedOf(path)?.folder;

/** Whether this file goes when the person leaves the save or closes the app: it was opened with a password, and no setup began. */
export function goesWhenLeft(path: string): boolean {
  const entry = openedOf(path);
  return !!entry && !entry.kept && !entry.isStuck;
}

/** The file with the password that this save came from, when the app knows it. */
export const lockedFileOf = (path: string): string | undefined => openedOf(path)?.lockedFile;

/** A run in the folder of a save says which file that save came from. */
export function noteLockedFile(path: string, lockedFile: string): void {
  const entry = openedOf(path);
  if (entry) entry.lockedFile ??= lockedFile;
}

/** The file with the password of a save that the person removed, or undefined when this save is still there. */
export const lockedFileOfRemoved = (path: string): string | undefined => (openedOf(path) ? undefined : removed.find(({ folder }) => isBelow(path, folder))?.lockedFile);

/** The folder of this opened save, also after the person removed it. */
export const folderOfCopy = (path: string): string | undefined => openedFolderOf(path) ?? removed.find(({ folder }) => isBelow(path, folder))?.folder;

/** Where readable saves are that a setup used. The person can remove them. */
export const readableCopies = (): string[] => opened.filter(({ kept }) => kept).map(({ folder }) => folder);

/**
 * Opens a file with a password. The save is readable in its own folder after this. When that did not work, no readable
 * copy is left, or the error names its place.
 */
export async function openLockedSave(settings: AppSettings, from: string, password: string): Promise<DiscoveredProfile> {
  const folder = await invoke<string>('make_opened_save_folder');
  const entry: Opened = { folder, lockedFile: from, kept: false, runs: 0, left: false };
  opened.push(entry);
  try {
    const path = await unlockInto(settings, from, folder, password);
    return { name: path.slice(folder.length + 1), path, availability: 'local' };
  } catch (err) {
    const isGone = await removeOrStick(entry);
    if (!(err instanceof LockedSaveFailed)) throw err;
    const { failure } = err;
    const why = failure.because ?? failure;
    // The engine writes into this folder alone, so nothing is left once it is gone.
    const places = isGone ? [] : failure.places ?? (why.kind === 'no-answer' ? [folder] : []);
    throw new LockedSaveFailed(places.length > 0 ? failureOf('readable-copy-left', '', { places, because: why }) : why);
  }
}

/**
 * Goes before the first run that changes this computer, and the run does not start when this rejects: without the mark,
 * the end of the app deletes what another try and a later save can need.
 */
export async function keepForSetup(path: string): Promise<void> {
  const entry = openedOf(path);
  if (!entry || entry.kept) return;
  await invoke('keep_opened_save_folder', { folder: entry.folder });
  entry.kept = true;
  tell();
}

/** Runs something that reads the opened save. Its folder is not removed in that time. */
export async function whileOpenedSaveRuns<T>(path: string, run: () => Promise<T>): Promise<T> {
  const entry = openedOf(path);
  if (!entry) return run();
  entry.runs += 1;
  tell();
  try {
    return await run();
  } finally {
    entry.runs -= 1;
    tell();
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
  await removeOrStick(entry);
}

/** The person is on the first screen, and no setup of these began. True when there was one. */
export function leaveUnstarted(): boolean {
  const unstarted = opened.filter(({ kept, isStuck, left }) => !kept && !isStuck && !left);
  for (const { folder } of unstarted) void leaveOpenedSave(folder);
  return unstarted.length > 0;
}

/** Removes a readable save for good, also after a setup. It rejects while a run uses it, and when the folder stays. */
export async function removeReadableCopy(folder: string): Promise<void> {
  const entry = opened.find((one) => one.folder === folder);
  if (!entry) return;
  if (entry.runs > 0) throw new Error('A setup uses this copy now. Wait until it ends.');
  try {
    await remove(entry, true);
  } catch (err) {
    entry.isStuck = true;
    tell();
    throw err;
  }
  removed.push(entry);
}

/** False when the folder stays. The screens then say where it is. */
async function removeOrStick(entry: Opened): Promise<boolean> {
  const isGone = await remove(entry, false).catch((err) => {
    console.warn('[opened-saves] The folder of an opened save stays:', err);
    return false;
  });
  if (!isGone && !entry.kept) {
    entry.isStuck = true;
    tell();
  }
  return isGone;
}

async function remove(entry: Opened, afterSetup: boolean): Promise<boolean> {
  const isGone = await invoke<boolean>('remove_opened_save_folder', { folder: entry.folder, afterSetup });
  if (isGone) opened = opened.filter((one) => one !== entry);
  tell();
  return isGone;
}

/** Removes what the last run of the app left, and finds the copies that a setup used. `failed`: readable copies that could not be removed. */
export async function cleanOpenedSaves(): Promise<{ failed: string[] }> {
  const left = await invoke<{ kept: string[]; failed: string[] } | null>('clean_opened_saves');
  for (const folder of left?.kept ?? []) {
    if (!openedFolderOf(folder)) opened.push({ folder, kept: true, runs: 0, left: false });
  }
  for (const folder of left?.failed ?? []) {
    if (!openedFolderOf(folder)) opened.push({ folder, kept: false, runs: 0, left: false, isStuck: true });
  }
  tell();
  return { failed: left?.failed ?? [] };
}
