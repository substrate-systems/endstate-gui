/** The file in which the engine writes a new recovery key, and the copies of it that a person saves. */

import { invoke, openFolder } from '@/lib/tauri-bridge';
import { showToast } from '@/components/ui/toast';

export const TOTAL_WORDS = 24;

/** Lines that begin with # are remarks, in the file of the engine and in the copy that a person saves. */
const isRemark = (line: string) => line.trim().startsWith('#');
const linesOf = (text: string): string[][] => text.split(/\r?\n/).filter((line) => !isRemark(line)).map((line) => line.split(/\s+/).filter(Boolean));
export const wordsOf = (text: string): string[] => linesOf(text).flat();

/** The words of a key are English, in small letters, and have 3 to 8 of them. */
const isKey = (words: readonly string[]) => words.length === TOTAL_WORDS && words.every((word) => /^[a-z]{3,8}$/.test(word));

/**
 * The words of the key in a text: all of it without the remarks, or the one line that is a key when somebody wrote a
 * line of their own beside it. With two such lines nobody knows which is the key, so there is none. `is_damaged` in
 * `cmd.rs` has the same rule.
 */
export function keyWordsOf(text: string): string[] | null {
  const lines = linesOf(text);
  if (isKey(lines.flat())) return lines.flat();
  const keys = lines.filter(isKey);
  return keys.length === 1 ? keys[0] : null;
}

/** Whose key it is. Files of older engines name neither. */
export interface KeyOwner { email?: string; /** YYYY-MM-DD */ madeOn?: string }

export interface KeyFile extends KeyOwner { words: string[] }

/** The engine writes "# Made on 2027-01-31 14:05 for user@example.com", without the last part when it knows no address. */
const MADE = /^#\s*Made on (\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2})?(?: for (\S+))?\s*$/m;

/** `null` when the file holds no key. */
export function readKeyFile(content: string): KeyFile | null {
  // An editor can put a byte-order mark before the first line.
  const text = content.replace(/^\uFEFF/, '');
  const words = keyWordsOf(text);
  if (!words) return null;
  const [, madeOn, email] = MADE.exec(text) ?? [];
  return { words, madeOn, email };
}

/** Why there is no key: Endstate may not open the file now, the file holds something else, or it is not there. */
export type NoKey = 'shut' | 'damaged' | 'gone';

/** The key in the file, or why there is none. The two texts are those of `read_text_file` in `cmd.rs`. */
export async function lookForKey(path: string): Promise<KeyFile | NoKey> {
  try {
    return readKeyFile(await invoke<string>('read_text_file', { path })) ?? 'damaged';
  } catch (err) {
    console.error('[recovery key]', err);
    const text = err instanceof Error ? err.message : String(err);
    return text.includes('File does not exist') ? 'gone' : text.includes('File is not text') ? 'damaged' : 'shut';
  }
}

/** Those of the files that hold a key now. One that cannot be opened now can hold one. */
export async function filesWithKey(paths: readonly string[]): Promise<string[]> {
  const found = await Promise.all(paths.map(lookForKey));
  return paths.filter((_, at) => found[at] !== 'gone' && found[at] !== 'damaged');
}

export const keyFileName = (path: string): string => path.replace(/^.*[\\/]/, '');

/** The day where the person is, as YYYY-MM-DD. */
export const today = (now = new Date()): string =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');

/** "31 January 2027" */
export const dayInWords = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The file of the engine has the same line. */
const WARNING = '# Anyone with this phrase can reset your passphrase and decrypt your data.';

/** The text that a person keeps. The form for a new password takes the whole of it. */
export const keyText = (words: string[], { email, madeOn }: KeyOwner): string =>
  ['# Endstate recovery key', ...(email ? [`# Account: ${email}`] : []), ...(madeOn ? [`# Made on: ${dayInWords(madeOn)}`] : []), WARNING, '', words.join(' '), ''].join('\n');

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
