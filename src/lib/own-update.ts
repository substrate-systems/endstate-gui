/**
 * The new version of Endstate itself: how far it is, and the one line that says so. The start screen shows the line. After
 * the press on its button every other screen has it too, at its foot.
 */

import { useSyncExternalStore } from 'react';
import { isAtWork, useComputerState } from './computer-state';

export type OwnUpdate =
  /** `installs`: Endstate can put it in and start again. Else the person gets it from the page of the releases. */
  | { at: 'found'; version: string; installs: boolean }
  /** In bytes. `of` is 0 while the server has not said it. */
  | { at: 'downloading'; done: number; of: number }
  /** It is here or in its place already, and Endstate starts again only when the person presses once more. */
  | { at: 'here' }
  /** What a screen shows instead of `here` while something is at work that a restart would cut off. */
  | { at: 'waits' }
  | { at: 'installing' }
  /** It is in its place, and Endstate could not start itself again. */
  | { at: 'installed' }
  | { at: 'not-downloaded' }
  | { at: 'not-installed' };

export interface OwnUpdateLine {
  text: string;
  warns?: boolean;
  /** Which version it is, for a person who points at the line. */
  title?: string;
  /** The button. */
  press?: string;
}

const megabytes = (bytes: number): string => (bytes / 1024 / 1024).toFixed(1);

export function ownUpdateLine(update: OwnUpdate): OwnUpdateLine {
  switch (update.at) {
    case 'found': return { text: 'A new version of Endstate is ready', title: `Version ${update.version}`, press: update.installs ? 'Restart to update' : 'Download' };
    case 'downloading': return { text: `Downloading the new version of Endstate: ${megabytes(update.done)}${update.of > 0 ? ` of ${megabytes(update.of)}` : ''} MB` };
    case 'here': return { text: 'The new version of Endstate is here', press: 'Restart to update' };
    case 'waits': return { text: 'The new version of Endstate is here. It waits until the work of Endstate is done' };
    case 'installing': return { text: 'Installing the new version of Endstate' };
    case 'installed': return { text: 'The new version of Endstate is installed. Close Endstate and open it again' };
    case 'not-downloaded': return { text: 'The new version of Endstate could not be downloaded', warns: true, press: 'Try again' };
    case 'not-installed': return { text: 'The new version of Endstate could not be installed. Download it instead', warns: true, press: 'Download' };
  }
}

export interface OwnUpdateNow {
  update: OwnUpdate;
  /** What the button of the line does. */
  onPress: () => void;
}

let now: OwnUpdateNow | null = null;
const listeners = new Set<() => void>();

export function setOwnUpdate(next: OwnUpdateNow | null): void {
  now = next;
  listeners.forEach((tell) => tell());
}

/** Null when there is no new version, and before the first check of it. */
export const ownUpdateNow = (): OwnUpdateNow | null => now;

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** The same for a screen, which offers no restart while something is at work. */
export function useOwnUpdate(): OwnUpdateNow | null {
  const own = useSyncExternalStore(subscribe, ownUpdateNow);
  const waits = isAtWork(useComputerState());
  return own?.update.at === 'here' && waits ? { ...own, update: { at: 'waits' } } : own;
}

/** What the last check said when it found no new version. Null before the first check, and as soon as there is one. */
export type OwnCheck = 'newest' | 'failed' | null;

let check: OwnCheck = null;

export function setOwnCheck(next: OwnCheck): void {
  check = next;
  listeners.forEach((tell) => tell());
}

export const useOwnCheck = (): OwnCheck => useSyncExternalStore(subscribe, () => check);
