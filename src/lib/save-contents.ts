/** What each saved file holds, from `profile inspect`: its apps with their icons, and when it was saved. */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DiscoveredProfile } from '@/file-discovery';
import type { ProfileInspectionData } from '../types';
import { lookOf, type AppLook } from './app-look';
import { isPart } from './app-part';
import { iconOf } from './known-apps';
import { day } from './manage-model';
import { isBundlePath } from './profile-extensions';
import { plainName } from './setup-text';

export interface SavedApp extends AppLook {
  key: string;
  name: string;
  /** What package managers call it. */
  refs: readonly string[];
}

export interface SaveContents {
  apps: readonly SavedApp[];
  /** Null when the file does not say it. */
  savedAt: string | null;
  data: ProfileInspectionData;
}

export function contentsOf(data: ProfileInspectionData): SaveContents {
  const at = data.profile.capturedAt;
  return {
    data,
    savedAt: at && !Number.isNaN(Date.parse(at)) ? at : null,
    apps: data.apps.map((app) => {
      const look = lookOf(app);
      const name = plainName(app.displayName, app.manifestAppId) || app.id;
      return { ...look, key: app.id, name, refs: app.packageRefs, ...(look.part || isPart(undefined, name, ...app.packageRefs) ? { part: true } : {}), icon: look.icon ?? iconOf({ refs: app.packageRefs, name }) };
    }),
  };
}

/** "saved 14 Dec", for the end of a line. */
export const savedOn = (contents: SaveContents | undefined, now: Date): string | null => (contents?.savedAt ? `saved ${day(contents.savedAt, now)}` : null);

/** Finds an app of the save by a package of it, else by a name that only one app has. */
export function findIn(contents: SaveContents | undefined): (refs: ReadonlyArray<string | null | undefined>, name: string) => SavedApp | undefined {
  const byRef = new Map<string, SavedApp>();
  const byName = new Map<string, SavedApp | null>();
  for (const app of contents?.apps ?? []) {
    for (const ref of app.refs) byRef.set(ref.toLowerCase(), app);
    const name = app.name.toLowerCase();
    byName.set(name, byName.has(name) ? null : app);
  }
  return (refs, name) => {
    for (const ref of refs) {
      const app = ref && byRef.get(ref.toLowerCase());
      if (app) return app;
    }
    return byName.get(name.toLowerCase()) ?? undefined;
  };
}

/** Whether the save has settings of an app. The settings of an app that is not in its list count when they name the app. */
export function settingsIn(contents: SaveContents): (app: { ref: string; name: string }) => boolean {
  const find = findIn(contents);
  const held = contents.data.settingsApps.filter(({ capturedEntryCount }) => capturedEntryCount > 0);
  const ofApps = new Set(held.map(({ appId }) => appId));
  const alone = findIn({ ...contents, apps: held.filter(({ associationStatus }) => associationStatus === 'not_in_profile')
    .map(({ id, displayName, packageRefs }) => ({ key: id, name: displayName, refs: packageRefs })) });
  return ({ ref, name }) => {
    const app = find([ref], name);
    return (!!app && ofApps.has(app.key)) || !!alone([ref], name);
  };
}

/**
 * What to call each save of a list, by its path. A save file goes without its ending, unless another save has that name:
 * then the ending is what tells them apart.
 */
export function saveNames(profiles: readonly DiscoveredProfile[]): ReadonlyMap<string, string> {
  const whole = profiles.map((profile): [string, string] => [profile.path, plainName(profile.displayName, profile.name) || profile.name]);
  const short = whole.map(([path, name]): [string, string] => [path, (isBundlePath(name) && plainName(name.replace(/\.[^.]+$/, ''))) || name]);
  const count = new Map<string, number>();
  for (const [, name] of short) count.set(name.toLowerCase(), (count.get(name.toLowerCase()) ?? 0) + 1);
  return new Map(short.map(([path, name], i) => [path, count.get(name.toLowerCase()) === 1 ? name : whole[i][1]]));
}

const markOf = ({ path, modified }: DiscoveredProfile): string => `${path}\n${modified ?? ''}`;
const canRead = ({ availability, problem, locked }: DiscoveredProfile): boolean => availability !== 'online-only' && !problem && !locked;

/** Kept while the app runs, for the file with this path and time. Null when the engine could not read it. */
const kept = new Map<string, SaveContents | null>();
export const forgetContents = (): void => kept.clear();

/** What a save holds. Undefined while nobody read it yet, and null when nobody can. */
export type ContentsOf = (profile: DiscoveredProfile) => SaveContents | null | undefined;

/**
 * Reads the saves of the list one after the other, the chosen one first. Nothing waits for it: a row or a board without
 * an answer shows what it knows.
 */
export function useSaveContents(profiles: readonly DiscoveredProfile[], chosen: DiscoveredProfile | null, inspect: ((path: string) => Promise<ProfileInspectionData>) | undefined, on: boolean): ContentsOf {
  const [, setRead] = useState(0);
  const next = [...(chosen ? [chosen] : []), ...(on && !chosen ? profiles : [])].find((profile) => canRead(profile) && !kept.has(markOf(profile)));
  const mark = inspect && next ? markOf(next) : null;
  const ask = useRef(inspect);
  ask.current = inspect;
  /** The file that the engine reads now. Another one waits for it. */
  const reads = useRef<string | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!mark || !next || reads.current) return;
    reads.current = mark;
    void Promise.resolve().then(() => ask.current!(next.path)).then(contentsOf).catch(() => null).then((contents) => {
      kept.set(mark, contents);
      reads.current = null;
      setRead((count) => count + 1);
      setTurn((count) => count + 1);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `mark` stands for the file
  }, [mark, turn]);
  const can = !!inspect;
  return useCallback((profile) => (!can || !canRead(profile) ? null : kept.get(markOf(profile))), [can]);
}
