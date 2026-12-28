/** What the computer had, or can have had, and its save does not. The person can still get it while the old computer is there. */
import type { SaveUnread } from '@/types';
import { captureSourceName } from './save-model';
import { moduleName } from './module-names';
import { joinPhrases } from './settings-kind';
import { managerName, oneLine, quotedName } from './setup-text';

export const NOT_IN_THE_SAVE = 'What Endstate could not read';
/** It stands above the list, because the list helps only as long as the old computer has everything. */
export const SAVE_AGAIN = 'If you still have the old computer, save it again there before you erase it. If not, get these apps and settings yourself.';

interface Gap { name: string; says: string }

/** A list of a newer engine can have entries of another kind. These are passed. */
const listOf = <T extends object>(list: readonly T[] | undefined): readonly T[] => (Array.isArray(list) ? list.filter((entry) => !!entry && typeof entry === 'object') : []);
const text = (value: unknown): string => (typeof value === 'string' ? oneLine(value) : '');
/** A save can have any text as a source, and it must not read as words of this app. */
const placeOf = (source: string): string => captureSourceName(source) ?? managerName(source);
const asTitle = (name: string): string => name.replace(/^the /, 'The ');

/** Names that this app does not have itself stand in quotation marks. Entries with no known app can be of one that is in the save, so they are no gap. */
function gapsOf({ apps, settings }: SaveUnread, places: readonly string[]): Gap[] {
  const from = (source: string) => (source && source !== 'uninstall_list' ? ` It is from ${placeOf(source)}.` : '');
  return [
    ...listOf(apps).flatMap(({ name, ref, source }) => {
      const called = text(name) || text(ref);
      return called ? [{ name: called, says: `Endstate could not read this app, so it is not in the save.${from(text(source))}` }] : [];
    }),
    ...listOf(settings).flatMap(({ moduleId, displayName }) => {
      const id = text(moduleId);
      if (id === '*') return [{ name: 'Settings of all apps', says: 'Endstate had no list of settings to look for.' }];
      return id ? [{ name: `Settings of ${quotedName(text(displayName), moduleName(id))}`, says: 'Endstate could not read all of them, so some can be missing.' }] : [];
    }),
    ...places.map((place) => ({ name: asTitle(place), says: 'Endstate could not read all of it, so apps from it can be missing.' })),
  ];
}

/** One line, and all of it in a list. Undefined when the save names no gap: an older save and a shared one never do. */
export function unreadInSave(unread: SaveUnread | undefined): { text: string; list: Gap[] } | undefined {
  if (!unread) return undefined;
  const places = [...new Set((Array.isArray(unread.sources) ? unread.sources : []).map(text).filter(Boolean).map(placeOf))];
  const list = gapsOf(unread, places);
  if (list.length === 0) return undefined;
  // A place says more than a count: many apps can be missing because of one.
  const line = places.length > 0 && places.length < 3
    ? `Endstate could not read all of ${joinPhrases(places)} when it made this save, so some apps can be missing`
    : 'Some apps or settings may be missing from this save';
  return { text: line, list };
}
