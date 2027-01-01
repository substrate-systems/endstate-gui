/**
 * The apps of the last look at this computer, with their names and icons. A look can take long, so a screen shows these
 * until the engine says more. They say what Endstate found then, and never what is there now: only the engine does.
 */

import { useSyncExternalStore } from 'react';
import { pngOnly } from './png-icon';
import type { Program } from './seen-programs';
import { oneLine } from './setup-text';

export interface KnownApp {
  source: string;
  /** What its package manager calls it. */
  ref: string;
  name: string;
  icon?: string;
  /** No app of a person, see `app-part`. */
  part?: boolean;
}

export interface KnownApps {
  apps: readonly KnownApp[];
  /** When Endstate found them, or null without them. */
  at: string | null;
}

/** More apps than this are no list of one computer, and a larger picture is no icon. */
const MOST = 1500;
const LARGEST = 48_000;

const BASE = 'endstate-known-apps';
const PLACE = 'looks';
const KEY = 'last-look';
const SETUPS = 'setups';

const NOTHING: KnownApps = { apps: [], at: null };
let known: KnownApps = NOTHING;
let icons: ReadonlyMap<string, string> = new Map();
/** The icons that a save had of the apps of the setups here, by their package. The newest stand last. */
let ofSetups: ReadonlyMap<string, string> = new Map();
const listeners = new Set<() => void>();

const byRef = (ref: string) => `ref:${ref.toLowerCase()}`;
const byName = (name: string) => `name:${name.toLowerCase()}`;

function readApp(value: unknown): KnownApp[] {
  if (typeof value !== 'object' || value === null) return [];
  const { source, ref, name, icon, part } = value as Record<string, unknown>;
  if (typeof source !== 'string' || typeof ref !== 'string' || typeof name !== 'string' || !ref || !oneLine(name)) return [];
  const picture = pngOnly(icon);
  return [{ source, ref, name: oneLine(name), ...(picture && picture.length <= LARGEST ? { icon: picture } : {}), ...(part === true ? { part } : {}) }];
}

function become(next: KnownApps) {
  const found = new Map<string, string>();
  const shared = new Set<string>();
  const seen = new Set<string>();
  for (const { ref, name, icon } of next.apps) {
    if (icon) found.set(byRef(ref), icon);
    // A name that two apps have does not say which icon is right.
    if (seen.has(byName(name))) shared.add(byName(name));
    else if (icon) found.set(byName(name), icon);
    seen.add(byName(name));
  }
  for (const name of shared) found.delete(name);
  known = next;
  icons = found;
  for (const listener of listeners) listener();
}

/** The programs that the look under way has seen already, by name. Its answer or its first app says more, and ends them. */
let programs: ReadonlyMap<string, string | undefined> = new Map();
let coming: Map<string, string | undefined> | null = null;
/** The same with their versions and makers, for the end of the look. */
const seen = new Map<string, Program>();

/** Some hundred of these come at once, so the screen hears of them together. */
export function noteProgram({ name, icon, maker, appVersion }: { name: string; icon?: string; maker?: string; appVersion?: string }): void {
  const plain = oneLine(name);
  // Endstate is no app of its own lists.
  if (!plain || plain === 'Endstate') return;
  seen.set(plain, {
    name: plain, icon: pngOnly(icon) ?? seen.get(plain)?.icon,
    ...(typeof maker === 'string' && oneLine(maker) && { maker: oneLine(maker) }), ...(typeof appVersion === 'string' && oneLine(appVersion) && { version: oneLine(appVersion) }),
  });
  if (!coming) {
    coming = new Map(programs);
    setTimeout(() => {
      if (!coming) return;
      programs = coming;
      coming = null;
      for (const listener of listeners) listener();
    }, 80);
  }
  coming.set(plain, pngOnly(icon) ?? coming.get(plain));
}

/** Every program that the look has named. */
export const programsSeen = (): Program[] => [...seen.values()];

/** The icon of an installed program with this name that is no app of the list. */
export const iconSeen = (name: string): string | undefined => [...seen.values()].find((program) => program.name.toLowerCase() === name.toLowerCase())?.icon;

/** A look begins. */
export function forgetPrograms(): void {
  coming = null;
  seen.clear();
  if (programs.size > 0) programs = new Map();
  for (const listener of listeners) listener();
}

/** The database of the web view stays when the app closes, and it has room for some hundred icons. */
const askStore = <T,>(mode: IDBTransactionMode, what: (looks: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((done, fail) => {
  const opening = indexedDB.open(BASE, 1);
  opening.onupgradeneeded = () => { opening.result.createObjectStore(PLACE); };
  opening.onerror = () => fail(opening.error);
  opening.onsuccess = () => {
    const asked = what(opening.result.transaction(PLACE, mode).objectStore(PLACE));
    asked.onsuccess = () => done(asked.result);
    asked.onerror = () => fail(asked.error);
    asked.transaction!.oncomplete = () => opening.result.close();
  };
});

/** Keeps the apps of a whole look, in the place of those before. */
export function rememberApps(looked: readonly unknown[], at = new Date().toISOString()): void {
  const apps = looked.flatMap(readApp).slice(0, MOST)
    // An icon that could not be read this time is still the icon of the app.
    .map((app) => (app.icon ? app : { ...app, icon: icons.get(byRef(app.ref)) }));
  if (apps.length === 0) return;
  programs = new Map();
  coming = null;
  become({ apps, at });
  askStore('readwrite', (looks) => looks.put({ apps, at }, KEY)).catch(() => {});
}

/** The icon that Endstate saw for this app: by its package, else by a name that only one app has. */
export function iconOf({ refs = [], name }: { refs?: ReadonlyArray<string | null | undefined>; name?: string }): string | undefined {
  for (const ref of refs) {
    const icon = ref && icons.get(byRef(ref));
    if (icon) return icon;
  }
  const named = name ? icons.get(byName(name)) : undefined;
  if (named) return named;
  for (const ref of refs) {
    const icon = ref && ofSetups.get(byRef(ref));
    if (icon) return icon;
  }
  return undefined;
}

/** Keeps the icons that a save had of the apps that a setup installed, for the history. */
export function rememberIcons(apps: ReadonlyArray<{ ref?: string | null; icon?: string }>): void {
  const next = new Map(ofSetups);
  for (const { ref, icon } of apps) {
    const picture = pngOnly(icon);
    if (!ref || !picture || picture.length > LARGEST) continue;
    next.delete(byRef(ref));
    next.set(byRef(ref), picture);
  }
  const kept = [...next].slice(-MOST);
  if (kept.length === ofSetups.size && kept.every(([ref, icon]) => ofSetups.get(ref) === icon)) return;
  ofSetups = new Map(kept);
  askStore('readwrite', (looks) => looks.put(kept, SETUPS)).catch(() => {});
}

let isRead = false;

/** Reads what an earlier start of the app kept. Without it, the first look begins with nothing. */
export async function loadKnownApps(): Promise<void> {
  if (isRead) return;
  isRead = true;
  try {
    const { apps, at } = ((await askStore('readonly', (looks) => looks.get(KEY))) ?? {}) as { apps?: unknown; at?: unknown };
    if (known === NOTHING && Array.isArray(apps) && typeof at === 'string' && !Number.isNaN(Date.parse(at))) become({ apps: apps.flatMap(readApp).slice(0, MOST), at });
  } catch {
    // It is only for the eye.
  }
  try {
    const kept: unknown = await askStore('readonly', (looks) => looks.get(SETUPS));
    if (!Array.isArray(kept)) return;
    const read = kept.flatMap((pair): Array<[string, string]> => { const icon = Array.isArray(pair) ? pngOnly(pair[1]) : undefined; return icon && typeof pair[0] === 'string' ? [[pair[0], icon]] : []; });
    // What came while this was read is newer.
    ofSetups = new Map([...read.slice(-MOST), ...ofSetups]);
  } catch {
    // The same.
  }
}

/** For the tests, which share one page. */
export function forgetKnownApps(): void {
  isRead = false;
  ofSetups = new Map();
  programs = new Map();
  coming = null;
  become(NOTHING);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useKnownApps = (): KnownApps => useSyncExternalStore(subscribe, () => known);

export const useProgramsHere = (): ReadonlyMap<string, string | undefined> => useSyncExternalStore(subscribe, () => programs);
