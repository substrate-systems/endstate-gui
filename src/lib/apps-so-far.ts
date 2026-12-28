/** What a screen shows while the engine looks for the apps: what it knew before, what is here, and what the look found. */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardItem } from '@/components/app/board/item';
import { isPart, partsLast } from './app-part';
import { iconOf, useKnownApps, useProgramsHere, type KnownApps } from './known-apps';
import { motionAllowed } from './motion';

export interface FoundApp {
  key: string;
  name: string;
  /** What its package manager calls it. */
  ref?: string;
  icon?: string;
  /** No app of a person, see `app-part`. */
  part?: boolean;
}

export interface AppsSoFar {
  items: BoardItem[];
  /** How many places the tray has. It is more than there are apps while others can still come. */
  slots: number;
  /** How many apps the engine has named, or null before the first one. */
  found: number | null;
  /** The app that came last, while they still come. */
  newest: string | null;
  /** When Endstate found the apps that stand there, while the engine has said nothing of its own. */
  from: string | null;
}

const STEP = 45;
/** So many steps show all, at one pace. */
const QUICK = 20;
/** How long it takes until all apps went into a file that is there already. */
export const PACKED_AFTER = STEP * QUICK + 450;

/** Lets apps that come at once show one after the other, so that a person sees them come. */
export function useOneByOne(total: number, quick = false): number {
  const [shown, setShown] = useState(total);
  const goesOn = shown < total && motionAllowed();
  useEffect(() => {
    if (!goesOn) return setShown(total);
    const timer = setInterval(() => setShown((now) => Math.min(total, now + Math.max(1, Math.ceil(quick ? total / QUICK : (total - now) / 24)))), STEP);
    return () => clearInterval(timer);
  }, [goesOn, total, quick]);
  return goesOn ? shown : total;
}

/** A tray for a few more than there are, in steps, so that it seldom gets a new size. */
const placesFor = (count: number): number => Math.max(1, Math.ceil(count / 40)) * 40;

const lower = (text: string) => text.toLowerCase();

/** The order that a list of apps has everywhere in the app. */
const byName = (a: FoundApp, b: FoundApp) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

/** The apps in the order of the last look, then the new ones. `all`: the engine has named each app. */
export function appsSoFar(known: KnownApps, programs: ReadonlyMap<string, string | undefined>, found: readonly FoundApp[], shown: number, all: boolean): AppsSoFar {
  const came = found.slice(0, shown);
  const comes = shown < found.length;
  const newest = came[came.length - 1];
  const parts = new Set<string>();
  const item = ({ key, name, icon, ref, part }: FoundApp, look: BoardItem['look']): BoardItem => {
    if (part || isPart(undefined, name)) parts.add(key);
    return { key, name, spoken: name, look, icon: icon ?? iconOf({ refs: [ref], name }) ?? programs.get(name) };
  };
  const lookOf = (app: FoundApp): BoardItem['look'] => (comes && app === newest ? 'busy' : 'plain');

  let items: BoardItem[];
  if (known.apps.length > 0) {
    const byRef = new Map(came.flatMap((app) => (app.ref ? [[lower(app.ref), app]] : [])));
    const byName = new Map(came.map((app) => [lower(app.name), app]));
    const here = new Set([...programs.keys()].map(lower));
    const used = new Set<FoundApp>();
    items = known.apps.map(({ source, ref, name, icon, part }) => {
      const app = byRef.get(lower(ref)) ?? byName.get(lower(name));
      if (app && !used.has(app)) {
        used.add(app);
        return item({ ...app, icon: app.icon ?? icon, part }, lookOf(app));
      }
      return item({ key: `known:${source}:${ref}`, ref, name, icon, part }, came.length === 0 && here.has(lower(name)) ? 'plain' : 'wait');
    });
    items.push(...came.filter((app) => !used.has(app)).map((app) => item(app, lookOf(app))));
  } else if (found.length > 0) {
    // The look says what counts now, so a program that it does not name goes.
    const isIn = new Set(came);
    items = found.flatMap((app) => (isIn.has(app) || programs.has(app.name) ? [item(app, lookOf(app))] : []));
  } else {
    items = [...programs].map(([name, icon]) => ({ key: `program:${name}`, name, icon })).sort(byName).map((app) => item(app, 'plain'));
  }
  return {
    items: partsLast(items, ({ key }) => parts.has(key)),
    slots: known.apps.length > 0 ? items.length : all ? found.length : placesFor(Math.max(items.length, found.length)),
    found: came.length || null,
    newest: comes || !all ? newest?.name ?? null : null,
    from: came.length === 0 && known.apps.length > 0 ? known.at : null,
  };
}

/** Those that came together stand by their name, and none moves when others come after it. */
function useOrder(found: readonly FoundApp[]): FoundApp[] {
  const before = useRef<string[]>([]);
  return useMemo(() => {
    const apps = new Map(found.map((app) => [app.key, app]));
    const kept = before.current.flatMap((key) => apps.get(key) ?? []);
    const seen = new Set(before.current);
    const ordered = [...kept, ...[...apps.values()].filter(({ key }) => !seen.has(key)).sort(byName)];
    before.current = ordered.map(({ key }) => key);
    return ordered;
  }, [found]);
}

/** `found` holds the apps that the engine has named in the look under way. `all`: it goes on with something else. */
export function useAppsSoFar(found: readonly FoundApp[], all: boolean): AppsSoFar {
  const known = useKnownApps();
  const programs = useProgramsHere();
  const ordered = useOrder(found);
  const shown = useOneByOne(ordered.length);
  return useMemo(() => appsSoFar(known, programs, ordered, shown, all), [known, programs, ordered, shown, all]);
}
