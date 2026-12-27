import { ownEntry } from './own-entry';

/** The names of the package managers that the engine reports, as a person knows them. */
const NAMES: Record<string, string> = {
  winget: 'Winget', msstore: 'Microsoft Store', chocolatey: 'Chocolatey', nix: 'Nix', nix_user: 'Nix', brew: 'Homebrew', flatpak: 'Flatpak', snap: 'Snap',
  // What the discovery on Linux calls the distribution, by the manager that lists its packages.
  debian: 'apt', rpm: 'RPM', arch: 'pacman', 'nix-user-profile': 'Nix', 'endstate-profile': 'Endstate',
};

/** A source without a name here shows as the engine calls it. */
export const sourceName = (source: string): string => ownEntry(NAMES, source) ?? source;
