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
