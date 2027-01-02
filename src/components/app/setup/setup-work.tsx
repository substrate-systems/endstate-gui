/** What stands on the board of a setup while Endstate looks at the computer, and while it installs. */

import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import type { AppEvent } from '@/lib/apply-utils';
import { byName } from '@/lib/by-name';
import { iconOf } from '@/lib/known-apps';
import type { SaveContents } from '@/lib/save-contents';
import { appModuleKey, settingsKind } from '@/lib/settings-kind';
import { plainName } from '@/lib/setup-text';
import type { BoardItem } from '../board/item';
import { Legend, StepButtons } from '../board/parts';
import { useRoom } from '../board/room';
import { WorkCard } from '../board/work-card';
import { asComes, needsSetup, type AppRow } from './app-rows';
import { appCount, boardItem, isInRun, trayOrder } from './rows';
import type { BoardWork } from './setup-board';
import { isFinished, NowCard, runItem, type RunRow } from './setup-progress';

const lower = (text: string) => text.toLowerCase();

/** What the save calls the settings of an app that it does not have. The engine makes an app of most of them. */
const groupsOf = ({ data }: SaveContents): Array<{ key: string; name: string; refs: readonly string[] }> => data.settingsApps
  .filter(({ associationStatus, moduleIds }) => associationStatus === 'not_in_profile' && moduleIds.some((id) => settingsKind(id) === 'app'))
  .map(({ id, displayName, moduleIds, packageRefs }) => ({ key: id, name: plainName(displayName, moduleIds[0]), refs: [...packageRefs, ...moduleIds.map(appModuleKey)] }));

/**
 * The apps of the save. Each is dim until the engine said something about it. Without the save there are only those of
 * the engine. Settings whose app is not in the save stand after all apps and are none. The engine says which those are,
 * and it looks for their apps too, so they stand here from the start.
 */
function lookedAt(contents: SaveContents | undefined, events: readonly AppEvent[]): { items: BoardItem[]; total: number } {
  const apps = events.filter(({ kind }) => !kind || kind === 'app');
  // The one that the engine told of last has the ring.
  const last = apps[apps.length - 1];
  if (!contents) {
    const items = new Map(apps.map(({ app, ref, name }): [string, BoardItem] => {
      const shown = plainName(name, app);
      return [app, { key: app, name: shown, spoken: shown, look: app === last.app ? 'busy' : 'plain', icon: iconOf({ refs: [ref, app], name: shown }) }];
    }));
    return { items: [...items.values()], total: 0 };
  }
  const said = new Set(apps.flatMap(({ app, ref, name }) => [app, ref, name]).flatMap((text) => (text ? [lower(text)] : [])));
  const newest = new Set(last ? [last.app, last.ref, last.name].flatMap((text) => (text ? [lower(text)] : [])) : []);
  const isIn = (set: ReadonlySet<string>, names: readonly string[]) => names.some((text) => set.has(lower(text)));
  const lookOf = (names: readonly string[]) => (!isIn(said, names) ? 'wait' : isIn(newest, names) ? 'busy' : 'plain');
  const items = contents.apps
    .map(({ key, name, icon, refs, part }): BoardItem & { part: boolean } => ({ part: !!part, key, name, icon, spoken: name, look: lookOf([key, name, ...refs]) }));
  const groups = groupsOf(contents)
    .map(({ key, name, refs }): BoardItem => ({ key, name, icon: iconOf({ refs, name }), spoken: `${name}, settings only`, look: lookOf(refs) }));
  return {
    items: [...items.sort((a, b) => Number(a.part) - Number(b.part) || byName(a, b)), ...groups.sort(byName)],
    total: items.length,
  };
}

/** As high as the box of the settings, which comes in its place. */
function SettingsPlace() {
  return <div className={useRoom().close ? 'mt-2 h-[50px] lg:mt-2.5' : 'mt-3 h-[58px] lg:mt-4'} />;
}

/** What the look is about, while the apps are dim. It lies over the places of what comes next, so that the apps keep their size. */
const WhichAreHere = ({ count }: { count?: number }) => (
  <WorkCard
    className="absolute inset-x-0 top-1 z-20 !mt-0 lg:top-3"
    picture={<span className="tone-save flex h-full w-full items-center justify-center rounded-xl bg-tone/25"><Search className="h-[22px] w-[22px]" aria-hidden="true" /></span>}
    name={count === undefined ? 'Which apps are already here?' : count === 1 ? 'Is the app already here?' : `Which of the ${count} apps are already here?`}
    says="Nothing is installed yet"
  />
);

interface LookingAt {
  /** The save and its day. */
  sub: string;
  contents: SaveContents | undefined;
  events: readonly AppEvent[];
  /** What the engine waits for before it looks. */
  waitsFor?: string | null;
}

/** The apps of the save at once. The engine answers for most of them at the end, so no number says how far it is. */
export function lookingWork({ sub, contents, events, waitsFor }: LookingAt): BoardWork {
  const { items, total } = lookedAt(contents, events);
  return {
    step: 'looking', title: 'Looking at this computer', sub: waitsFor ? <span role="status">{waitsFor}</span> : sub, items, canSearch: true,
    // As high as what comes in their place, so that the apps keep their size.
    below: (
      <>
        <Legend keep chosen={null} onChoose={() => {}} entries={[]} />
        <div className="relative">
          <WhichAreHere count={contents?.data.apps.length || undefined} />
          {!!contents?.data.settingsApps.length && <SettingsPlace />}
        </div>
        {/* The place of "See the settings" too. */}
        <StepButtons low={!!contents?.data.settingsApps.length && <span aria-hidden="true" className="h-9" />}>
          {/* As large as the button that comes here. Its words are no text of the page. */}
          <span aria-hidden="true" data-label={`Install ${appCount(total)}`} className="invisible inline-flex h-11 px-7 text-[16px] font-semibold before:content-[attr(data-label)] lg:h-12" />
        </StepButtons>
      </>
    ),
  };
}

/** An app of the setup that this run does not install. Nothing asks about it while the run works. */
export function besideRun(before: AppRow): BoardItem {
  const row = asComes(before);
  const item = boardItem(needsSetup(row) ? { ...row, word: undefined, group: isInRun(row) ? 'setup' : row.group } : row);
  return { ...item, look: item.look === 'plain' ? 'plain' : 'out' };
}

interface Run {
  title: string;
  /** In the place of how many apps are done. */
  sub?: string;
  /** The apps that the run installs. */
  rows: readonly RunRow[];
  /** The other apps of the setup, in their places on the board. */
  others?: readonly BoardItem[];
  /** All of them in the order of the board, by key. */
  order?: readonly string[];
  /** What happens when no app is at work, for example "Getting ready". */
  now?: string;
  /** The extension or tool at work, in the one line that it gets. */
  nowName?: string;
  /** When the engine began with it. Absent once it has ended. */
  nowSince?: number;
  /** What the engine waits for. The app at work waits too, and its line says so. */
  waits?: string | null;
  /** The engine is still at the apps, so between two of them the last one stands there. */
  atApps?: boolean;
  /** What the engine says, line by line. */
  steps?: ReactNode;
  children?: ReactNode;
}

/** How far a run is. Every number and state is what the engine said, and nothing is guessed. */
export function runWork({ title, sub, rows, others = [], order, now, nowName, nowSince, waits, atApps, steps, children }: Run): BoardWork {
  const ended = atApps ? rows.filter((row) => isFinished(row) && row.at !== undefined && row.word) : [];
  const busy = rows.find(({ state }) => state === 'busy');
  const items = new Map([...rows.map(runItem), ...others].map((item) => [item.key, item]));
  return {
    step: 'working', title, busy: busy?.key, readable: true, isRun: true,
    sub: sub ?? (rows.length > 0 ? <span className="tabular-nums">{rows.filter(isFinished).length} of {appCount(rows.length)}</span> : undefined),
    items: order ? order.flatMap((key) => items.get(key) ?? []) : [...items.values()],
    steps,
    below: (
      <>
        <NowCard busy={busy && waits ? { ...busy, word: waits, since: undefined } : busy} last={ended.sort((a, b) => b.at! - a.at!)[0]} name={nowName && <span className="block truncate" title={nowName}>{nowName}</span>} text={now} since={nowSince} />
        {children}
      </>
    ),
  };
}

interface Stopped {
  title: string;
  /** Why, in the words of the engine. */
  sub?: string;
  /** Every app of the setup. */
  rows: readonly AppRow[];
  children: ReactNode;
}

/** The board after a look that did not go through, and when a changed file stopped a run before it began. No app leaves its place. */
export const stoppedWork = ({ title, sub, rows, children }: Stopped): BoardWork =>
  ({ step: 'error', title, sub: sub && <span className="text-status-warning">{sub}</span>, items: trayOrder(rows).map(boardItem), below: children });
