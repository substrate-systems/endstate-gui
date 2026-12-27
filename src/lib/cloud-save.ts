/** A save that comes from online into the folder of the saves on this computer. */

import type { BackupListItem } from '@/types';
import { joinLocalPath } from './local-path';
import { nameProblem } from './save-name';
import { quotedName } from './setup-text';

const MOST_LETTERS = 60;
const MOST_NAMES = 5;

/**
 * The folder that this state of the save comes into. A later state gets a folder of its own, so nothing that is
 * here is written over, and the same state is not fetched twice.
 */
export function cloudSaveFolder({ id, name, updatedAt, latestVersionId }: BackupListItem, directory: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are refused in a file name on Windows
  const words = [...name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim()].slice(0, MOST_LETTERS).join('').trim();
  const saved = new Date(updatedAt);
  const state = Number.isNaN(saved.getTime()) ? (latestVersionId ?? id).replace(/[^\w-]+/g, '-') : saved.toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.');
  const folder = `${words || 'save'} ${state}`;
  return joinLocalPath(directory, nameProblem(folder) || folder.startsWith('.') ? `save ${state}` : folder);
}

/** Whether a file is in this folder. Windows does not tell `\` from `/`, nor `A` from `a`. */
export function isBelow(path: string, folder: string): boolean {
  const key = (text: string) => (folder.startsWith('/') ? text : text.replace(/\\/g, '/').toLowerCase()).replace(/\/+$/, '');
  return key(path).startsWith(`${key(folder)}/`);
}

/** Which files of an online save did not come, because this computer has no such names: Windows has no "a:b.txt". */
export function leftOutText(leftOut: readonly string[] | undefined): string | null {
  if (!leftOut?.length) return null;
  const shown = leftOut.slice(0, MOST_NAMES).map((file) => quotedName(file) || 'a file');
  const more = leftOut.length - shown.length;
  if (more > 0) shown.push(`${more} more`);
  const names = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0];
  return `This computer could not take ${names} from the save, because of ${leftOut.length === 1 ? 'its name' : 'their names'}. ${leftOut.length === 1 ? 'It is' : 'They are'} still in the save online.`;
}
