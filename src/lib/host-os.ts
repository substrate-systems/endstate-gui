import { createContext, useContext } from 'react';

/** The OS the engine runs on, as `capabilities.data.platform.os` reports it (Go's GOOS values). */
export type HostOs = 'windows' | 'linux' | 'darwin';

export function hostOsFromCapabilities(os: string | null | undefined): HostOs | null {
  return os === 'windows' || os === 'linux' || os === 'darwin' ? os : null;
}

/**
 * `null` means the engine has not reported an OS yet, or is too old to say. The
 * app shipped Windows-only, so that case keeps the Windows wording.
 */
export const HostOsContext = createContext<HostOs | null>(null);

export function useHostOs(): HostOs | null {
  return useContext(HostOsContext);
}

export function isUnixHost(os: HostOs | null): boolean {
  return os === 'linux' || os === 'darwin';
}

/** "another Windows PC" on Windows, "another computer" on Linux and macOS. */
export function anotherComputer(os: HostOs | null): string {
  return isUnixHost(os) ? 'another computer' : 'another Windows PC';
}

/** "this PC" on Windows, "this computer" on Linux and macOS. */
export function thisComputer(os: HostOs | null): string {
  return isUnixHost(os) ? 'this computer' : 'this PC';
}

/** "PC" on Windows, "computer" on Linux and macOS, for a sentence like "On your new PC". */
export function computerNoun(os: HostOs | null): string {
  return isUnixHost(os) ? 'computer' : 'PC';
}

const DRIVE_PATH = /^[A-Za-z]:[\\/]/;
const UNC_PATH = /^[\\/]{2}[^\\/]+[\\/][^\\/]+/;

/**
 * Whether a typed storage folder is a full path for the host OS, so the field can
 * answer before anything is stored. The Rust command boundary (`ensure_dir`,
 * `require_full_folder_path` in engine-core) is the authority and refuses the same
 * values; with no reported OS this accepts either form and leaves that check to decide.
 */
export function isFullFolderPath(path: string, os: HostOs | null): boolean {
  const windowsForm = DRIVE_PATH.test(path) || UNC_PATH.test(path);
  const unixForm = path.startsWith('/');
  if (isUnixHost(os)) return unixForm;
  if (os === 'windows') return windowsForm;
  return windowsForm || unixForm;
}

export function fullFolderPathMessage(os: HostOs | null): string {
  const example = os === 'linux' ? '/home/you/Setups' : os === 'darwin' ? '/Users/you/Setups' : null;
  return example
    ? `That isn't a full folder path. Enter one that starts with /, like ${example}.`
    : "That isn't a full folder path. Enter one that starts with a drive letter, like C:\\Users\\you\\Setups.";
}
