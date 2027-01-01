/** The file in which the engine writes a new recovery key, and the copies of it that a person saves. */

import { openFolder } from '@/lib/tauri-bridge';
import { showToast } from '@/components/ui/toast';

export const TOTAL_WORDS = 24;

/** Lines that begin with # are remarks, in the file of the engine and in the copy that a person saves. */
const isRemark = (line: string) => line.trim().startsWith('#');
export const wordsOf = (text: string): string[] => text.split(/\r?\n/).filter((line) => !isRemark(line)).join(' ').split(/\s+/).filter(Boolean);

/** Whose key it is. Files of older engines name neither. */
export interface KeyOwner { email?: string; /** YYYY-MM-DD */ madeOn?: string }

export interface KeyFile extends KeyOwner { words: string[] }

/** The engine writes "# Made on 2027-01-31 14:05 for user@example.com", without the last part when it knows no address. */
const MADE = /^#\s*Made on (\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2})?(?: for (\S+))?\s*$/m;

/** `null` when the file holds no key: any other number of words is none. */
export function readKeyFile(content: string): KeyFile | null {
  const words = wordsOf(content);
  if (words.length !== TOTAL_WORDS) return null;
  const [, madeOn, email] = MADE.exec(content) ?? [];
  return { words, madeOn, email };
}

export const keyFileName = (path: string): string => path.replace(/^.*[\\/]/, '');

/** "31 January 2027" */
export const dayInWords = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The text that a person keeps. The form for a new password takes the whole of it. */
export const keyText = (words: string[], { email, madeOn }: KeyOwner): string =>
  ['# Endstate recovery key', ...(email ? [`# Account: ${email}`] : []), ...(madeOn ? [`# Made on: ${dayInWords(madeOn)}`] : []), '', words.join(' '), ''].join('\n');

/**
 * A name of its own for each key, so that one copy never takes the place of another. Two attempts can have one address
 * and one day, so the end of the name of the engine's file comes last: that differs each time.
 */
export function copyName(path: string, { email, madeOn }: KeyOwner): string {
  const own = keyFileName(path).replace(/\.txt$/i, '').replace(/^recovery-?/, '').split('-').pop();
  return ['endstate-recovery-key', email, madeOn, own].filter(Boolean).join('-').replace(/[^\p{L}\p{N}@._+-]+/gu, '-');
}

/** Opens the folder of the file. The whole path is on the screen only when that fails: then there is no other way to it. */
export function showKeyFile(path: string): void {
  const folder = path.replace(/[\\/][^\\/]*$/, '');
  openFolder(folder).catch(() => showToast(`Endstate could not open this folder: ${folder}`, 'error'));
}
