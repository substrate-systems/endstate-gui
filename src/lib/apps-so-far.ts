/** The apps that stand on a screen while the engine looks: those of the last look, or the names that this one gave. */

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
  /** How many apps the engine has named, or null while it still looks for them. */
  found: number | null;
  /** When Endstate found the apps that stand there, or null when it never looked before. */
  from: string | null;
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

/**
 * The apps of the last look keep their places until this one has ended, and only the end says what is new or gone.
 * Without a last look, the names of the installed programs stand there, and then the apps that the engine named.
 * `found` is null while the engine still looks for them: nothing is counted before. None is marked, because nobody
 * knows which one it looks at now.
 */
export function appsSoFar(known: KnownApps, programs: ReadonlyMap<string, string | undefined>, found: readonly FoundApp[] | null): AppsSoFar {
  const icons = new Map([...programs].map(([name, icon]) => [lower(name), icon]));
  const item = ({ key, name, icon, ref, part }: FoundApp): BoardItem => (
    { key, name, spoken: name, look: 'plain', part: part || isPart(undefined, name), icon: icon ?? iconOf({ refs: [ref], name }) ?? icons.get(lower(name)) }
  );
  const count = found && found.length > 0 ? found.length : null;
  if (known.apps.length > 0) {
    const items = known.apps.map((app) => item({ ...app, key: `known:${app.source}:${app.ref}` }));
    return { items: partsLast(items, ({ part }) => part), slots: items.length, found: count, from: known.at };
  }
  const items = count ? partsLast(found!.map(item), ({ part }) => part) : [...programs].map(([name, icon]) => item({ key: `program:${name}`, name, icon }));
  return { items, slots: placesFor(items.length), found: count, from: null };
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

const NONE: readonly FoundApp[] = [];

/** `found`: the apps that the engine has named in the look under way, or null while it still looks for them. */
export function useAppsSoFar(found: readonly FoundApp[] | null): AppsSoFar {
  const known = useKnownApps();
  const programs = useProgramsHere();
  const named = useOrder(found ?? NONE, keyOfApp);
  const seen = useOrder(useMemo(() => [...programs].map(([name, icon]) => ({ name, icon })), [programs]), keyOfProgram);
  const isNamed = found !== null;
  return useMemo(() => appsSoFar(known, new Map(seen.map(({ name, icon }) => [name, icon])), isNamed ? named : null), [known, seen, named, isNamed]);
}
