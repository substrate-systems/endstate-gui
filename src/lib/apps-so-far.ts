/** What a screen shows while the engine looks for the apps: what it knew before, what is here, and what the look found. */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardItem } from '@/components/app/board/item';
import { isPart, partsLast } from './app-part';
import { byName } from './by-name';
import { iconOf, useKnownApps, useProgramsHere, type KnownApps } from './known-apps';
import { motionAllowed, MS } from './motion';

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
  /** The app that the engine named last, while it still names them. */
  newest: string | null;
  /** When Endstate found the apps that stand there, or null when it never looked before. */
  from: string | null;
  /** How many of those the engine has named again. */
  again: number;
}

const STEP = 45;
/** So many steps show all, at one pace. */
const STEPS = 20;
/** How long it takes until all apps went into a file that is there already. */
export const PACKED_AFTER = STEP * STEPS + MS.seat;

/** Lets apps that come at once show one after the other, so that a person sees them come. */
export function useOneByOne(total: number): number {
  const [shown, setShown] = useState(total);
  const goesOn = shown < total && motionAllowed();
  // More can come at any moment. That does not start the wait for the next step again.
  const most = useRef(total);
  most.current = total;
  useEffect(() => { if (!goesOn) setShown(total); }, [goesOn, total]);
  useEffect(() => {
    if (!goesOn) return;
    const timer = setInterval(() => setShown((now) => Math.min(most.current, now + Math.max(1, Math.ceil(most.current / STEPS)))), STEP);
    return () => clearInterval(timer);
  }, [goesOn]);
  return goesOn ? shown : total;
}

/** A tray for a few more than there are, in steps, so that it seldom gets a new size. */
const placesFor = (count: number): number => Math.max(40, Math.ceil(count / 20) * 20);

const lower = (text: string) => text.toLowerCase();

interface How {
  /** The engine has named each app, and goes on with something else. */
  all: boolean;
  /** The list of installed programs is all that this look says before its end, so an app in it is bright. */
  bySight?: boolean;
}

/**
 * The apps in the order of the last look, then the new ones. Without a last look, those of the list of installed
 * programs stand there. An app is dim until the engine has named it, and none goes before the look has ended: only
 * then is it known what counts.
 */
export function appsSoFar(known: KnownApps, programs: ReadonlyMap<string, string | undefined>, found: readonly FoundApp[], { all, bySight = false }: How): AppsSoFar {
  const newest = all ? undefined : found[found.length - 1];
  const icons = new Map([...programs].map(([name, icon]) => [lower(name), icon]));
  const item = ({ key, name, icon, ref, part }: FoundApp, look: BoardItem['look']): BoardItem => (
    { key, name, spoken: name, look, part: part || isPart(undefined, name), icon: icon ?? iconOf({ refs: [ref], name }) ?? icons.get(lower(name)) }
  );
  const byRef = new Map(found.flatMap((app) => (app.ref ? [[lower(app.ref), app]] : [])));
  const byName = new Map(found.map((app) => [lower(app.name), app]));
  const used = new Set<FoundApp>();
  const stands = (app: FoundApp): BoardItem => {
    const named = (app.ref && byRef.get(lower(app.ref))) || byName.get(lower(app.name));
    if (!named || used.has(named)) return item(app, bySight && icons.has(lower(app.name)) ? 'plain' : 'wait');
    used.add(named);
    return item({ ...named, icon: named.icon ?? app.icon, part: app.part }, named === newest ? 'busy' : 'plain');
  };
  const isKnown = known.apps.length > 0;
  const items = (isKnown ? known.apps.map((app) => ({ ...app, key: `known:${app.source}:${app.ref}` })) : [...programs].map(([name, icon]) => ({ key: `program:${name}`, name, icon }))).map(stands);
  items.push(...found.filter((app) => !used.has(app)).map((app) => item(app, app === newest ? 'busy' : 'plain')));
  return {
    items: isKnown ? partsLast(items, ({ part }) => part) : items,
    slots: isKnown ? items.length : placesFor(items.length),
    found: found.length || null,
    newest: newest?.name ?? null,
    from: isKnown ? known.at : null,
    again: isKnown ? used.size : 0,
  };
}

/** Those that came together stand by their name, and none moves when others come after it. */
function useOrder<T extends { name: string }>(found: readonly T[], keyOf: (one: T) => string): T[] {
  const before = useRef<string[]>([]);
  return useMemo(() => {
    const apps = new Map(found.map((app) => [keyOf(app), app]));
    const kept = before.current.flatMap((key) => apps.get(key) ?? []);
    const seen = new Set(before.current);
    const ordered = [...kept, ...[...apps.values()].filter((app) => !seen.has(keyOf(app))).sort(byName)];
    before.current = ordered.map(keyOf);
    return ordered;
  }, [found, keyOf]);
}

const keyOfApp = ({ key }: FoundApp) => key;
const keyOfProgram = ({ name }: { name: string }) => name;

/** `found` holds the apps that the engine has named in the look under way. */
export function useAppsSoFar(found: readonly FoundApp[], { all, bySight }: How): AppsSoFar {
  const known = useKnownApps();
  const programs = useProgramsHere();
  const named = useOrder(found, keyOfApp);
  const seen = useOrder(useMemo(() => [...programs].map(([name, icon]) => ({ name, icon })), [programs]), keyOfProgram);
  return useMemo(() => appsSoFar(known, new Map(seen.map(({ name, icon }) => [name, icon])), named, { all, bySight }), [known, seen, named, all, bySight]);
}
