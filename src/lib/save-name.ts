/** The name of a saved file, without its ending. It has to work on every system that the file may go to. */

import { DEFAULT_BUNDLE_EXTENSION } from './profile-extensions';

export function cleanName(text: string): string {
  const name = text.trim();
  return name.toLowerCase().endsWith(DEFAULT_BUNDLE_EXTENSION) ? name.slice(0, -DEFAULT_BUNDLE_EXTENSION.length).trim() : name;
}

// eslint-disable-next-line no-control-regex -- control characters are refused in a file name on Windows
const REFUSED = /[\\/:*?"<>|\u0000-\u001f]/;
// nosemgrep: ep-word-search-js -- the names that Windows reserves for devices
const KEPT_BY_WINDOWS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
/** File systems allow 255 bytes. The rest is for the ending and a number. */
const MOST_BYTES = 240;

export function nameProblem(name: string): string | null {
  if (!name) return 'Give the file a name';
  if (REFUSED.test(name)) return 'A name cannot have / \\ : * ? " < > |';
  if (name.endsWith('.')) return 'A name cannot end with a dot';
  if (KEPT_BY_WINDOWS.test(name)) return 'Windows keeps this name for itself';
  if (new TextEncoder().encode(name).length > MOST_BYTES) return 'This name is too long';
  return null;
}

export function firstName(now: Date): string {
  const month = now.toLocaleDateString('en-GB', { month: 'short' }).toLowerCase();
  return `my-computer-${now.getDate()}-${month}`;
}

/** The name itself when it is free, else the same name with the next free number, else null. */
export async function freeName(name: string, taken: (name: string) => Promise<boolean>): Promise<string | null> {
  if (!(await taken(name))) return name;
  // A file system that answers yes to everything must not hold the screen.
  for (let number = 2; number <= 999; number++) {
    if (!(await taken(`${name}-${number}`))) return `${name}-${number}`;
  }
  return null;
}

const PERSONAL = /^(?:[A-Za-z]:)?[\\/](?:var[\\/])?(?:Users|home)[\\/][^\\/]+(?=[\\/]|$)/i;

/** A folder in words: its last names, without the personal folder that everything is in, and with the drive of another place. */
export function folderInWords(path: string): string {
  const personal = PERSONAL.exec(path)?.[0];
  const names = path.slice(personal?.length ?? 0).replace(/^\/(?:run\/)?media\/[^/]+\//, '').split(/[\\/]+/).filter(Boolean);
  if (personal) return names.length > 0 ? [...(names.length > 3 ? ['…'] : []), ...names.slice(-3)].join(' › ') : 'your own folder';
  return (names.length > 4 ? [names[0], '…', ...names.slice(-2)] : names).join(' › ') || path;
}

/** The same as a person says it, where the card of this computer has little room. */
export const folderOfSaves = (path: string): string => {
  const words = folderInWords(path);
  return PERSONAL.test(path) && /^Documents › Endstate(?: › Profiles)?$/.test(words) ? 'Documents, in the Endstate folder' : words;
};

/** Folders that a service copies to other computers. What is in them does not end with this disk. */
const SYNCED = /^(?:onedrive|dropbox|google ?drive|my drive|icloud ?drive|nextcloud|proton ?drive)(?![a-z])/i;
/** More of them, with names that an ordinary folder can have too. macOS has the last two for services. */
const MAYBE_SYNCED = /^(?:owncloud|box(?: sync)?$|pcloud|mega(?:sync)?$|syncthing|sync$|synology ?drive|yandex\.?disk|tresorit|jottacloud|cloudstorage$|mobile documents$)(?![a-z])/i;

const namesIn = (path: string) => path.split(/[\\/]+/);
const driveOf = (path: string) => /^[A-Za-z]:(?=[\\/])/.exec(path)?.[0].toLowerCase();

/**
 * Whether a file is on the own disk of this computer, as far as its path says it. `ownFolder` is a folder
 * that is known to be the person's own. Another drive, a share or a folder that may be synced is not known to be.
 */
export function isOnOwnDisk(path: string, ownFolder: string): boolean {
  if (namesIn(path).some((name) => SYNCED.test(name) || MAYBE_SYNCED.test(name))) return false;
  if (driveOf(ownFolder)) return driveOf(path) === driveOf(ownFolder);
  const personal = PERSONAL.exec(ownFolder)?.[0];
  return !!personal && path.startsWith(`${personal}/`);
}

/**
 * The same with three answers, for a person who may wipe this computer: false only when the path says that the file is
 * elsewhere, and undefined when it says neither. `ownFolders` are folders of this computer, which can be on two drives.
 */
export function onThisDisk(path: string, ownFolders: readonly string[]): boolean | undefined {
  const drive = driveOf(path);
  const own = ownFolders.map(driveOf).filter((one) => one !== undefined);
  const isElsewhere = /^[\\/]{2}/.test(path) || /^\/(?:run\/media|media|mnt|Volumes)\//.test(path)
    || (!!drive && own.length > 0 && !own.includes(drive)) || namesIn(path).some((name) => SYNCED.test(name));
  if (isElsewhere) return false;
  return ownFolders.some((folder) => isOnOwnDisk(path, folder)) || undefined;
}
