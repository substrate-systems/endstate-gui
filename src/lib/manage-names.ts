/** The names on the screen "Manage this computer" that may still change. Each has this one place. */

import { ownEntry } from './own-entry';
import { shortName } from './setup-text';

export const DAILY_CHECK = 'Daily check';
export const DAILY_CHECK_SWITCH = 'Check once a day';
/** The switch that lets the daily check add to the save: its name in Manage and in the settings, its name on the receipt of a save, and what it does. */
export const SAVE_CHANGES_SWITCH = 'Save what changed';
export const KEEP_SAVE_SWITCH = 'Keep it up to date';
export const KEPT_BY_ITSELF = 'Versions, and apps you add. Settings only when you save';

export const BY_HAND = 'By hand';
export const BY_HAND_GROUP = 'You update these by hand';
/** After a number: "2 you update by hand". */
export const BY_HAND_COUNT = 'you update by hand';

const SOURCE_NAMES: Record<string, string> = {
  winget: 'Winget',
  msstore: 'the Microsoft Store',
  chocolatey: 'Chocolatey',
  flatpak: 'Flatpak',
  brew: 'Homebrew',
  nix: 'Endstate',
  nix_user: 'your own Nix profile',
  uninstall_list: 'its own installer',
  by_hand: 'its maker',
  other: 'another place',
};

/** The words for a stable word of the engine, or undefined when this app does not know it. */
export function wordFor(words: Record<string, string>, word: string | undefined): string | undefined {
  return ownEntry(words, word);
}

/**
 * Why nobody can start an update that the engine found, by its `reason`. An update with any `reason` has no
 * button, and one that is not here gets a general sentence.
 */
export const CANNOT_START: Record<string, string> = {
  new_version_unknown: "Endstate couldn't read the new version",
};

/** The name of a source inside a sentence. A source without a name here shows as the engine calls it. */
export function sourceName(source: string): string {
  return wordFor(SOURCE_NAMES, source) ?? (shortName(source) || SOURCE_NAMES.other);
}

/** The name of a source in a list of sources. */
export function sourceInList(source: string): string {
  if (source === 'uninstall_list') return 'apps with their own installer';
  return source === 'other' ? 'other apps' : sourceName(source);
}
