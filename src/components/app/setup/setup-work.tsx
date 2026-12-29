/** What stands on the board of a setup while Endstate looks at the computer, and while it installs. */

import type { ReactNode } from 'react';
import type { AppEvent } from '@/lib/apply-utils';
import { byName } from '@/lib/by-name';
import { iconOf } from '@/lib/known-apps';
import type { SaveContents } from '@/lib/save-contents';
import { settingsKind } from '@/lib/settings-kind';
import { plainName } from '@/lib/setup-text';
import type { BoardItem } from '../board/item';
import { Legend, StepButtons } from '../board/parts';
import { needsSetup, type AppRow } from './app-rows';
import { appCount, boardItem, isInRun, trayOrder } from './rows';
import type { BoardWork } from './setup-board';
import { isFinished, NowCard, runItem, type RunRow } from './setup-progress';

const lower = (text: string) => text.toLowerCase();

/** What the save calls the settings of an app that it does not have. The engine makes an app of most of them. */
const groupsOf = ({ data }: SaveContents): Array<{ key: string; name: string }> => data.settingsApps
  .filter(({ associationStatus, moduleIds }) => associationStatus === 'not_in_profile' && moduleIds.some((id) => settingsKind(id) === 'app'))
  .map(({ id, displayName, moduleIds }) => ({ key: id, name: plainName(displayName, moduleIds[0]) }));

/**
 * The apps of the save. Each is dim until the engine said something about it. Without the save there are only those of
 * the engine. The engine also looks for the apps that the save has only settings of, so these stand here from the
 * start, and count as soon as it names them.
 */
function lookedAt(contents: SaveContents | undefined, events: readonly AppEvent[]): { items: BoardItem[]; seen: number; total: number } {
  const apps = events.filter(({ kind }) => !kind || kind === 'app');
  // The one that the engine told of last has the ring.
  const last = apps[apps.length - 1];
  if (!contents) {
    const items = new Map(apps.map(({ app, ref, name }): [string, BoardItem] => {
      const shown = plainName(name, app);
      return [app, { key: app, name: shown, spoken: shown, look: app === last.app ? 'busy' : 'plain', icon: iconOf({ refs: [ref, app], name: shown }) }];
    }));
    return { items: [...items.values()], seen: items.size, total: 0 };
  }
  const said = new Set(apps.flatMap(({ app, ref, name }) => [app, ref, name]).flatMap((text) => (text ? [lower(text)] : [])));
  const newest = new Set(last ? [last.app, last.ref, last.name].flatMap((text) => (text ? [lower(text)] : [])) : []);
  const isIn = (set: ReadonlySet<string>, names: readonly string[]) => names.some((text) => set.has(lower(text)));
  const lookOf = (names: readonly string[]) => (!isIn(said, names) ? 'wait' : isIn(newest, names) ? 'busy' : 'plain');
  const items = contents.apps
    .map(({ key, name, icon, refs, part }): BoardItem & { part: boolean } => ({ part: !!part, key, name, icon, spoken: name, look: lookOf([key, name, ...refs]) }));
  const groups = groupsOf(contents)
    .map(({ key, name }): BoardItem & { part: boolean } => ({ part: false, key, name, icon: iconOf({ refs: [], name }), spoken: name, look: lookOf([name]) }));
  return {
    items: [...items, ...groups].sort((a, b) => Number(a.part) - Number(b.part) || byName(a, b)),
    seen: [...items, ...groups].filter(({ look }) => look !== 'wait').length,
    total: items.length + groups.filter(({ look }) => look !== 'wait').length,
  };
}

interface LookingAt {
  /** The save and its day. */
  sub: string;
  contents: SaveContents | undefined;
  events: readonly AppEvent[];
  /** Another program that the engine waits for. */
  waitsFor?: string | null;
  /** The way to what the save is. It is there from the start, so that nobody waits for the look to delete an old save. */
  about?: ReactNode;
}

/** The apps of the save at once, and how far the look at this computer is. */
export function lookingWork({ sub, contents, events, waitsFor, about }: LookingAt): BoardWork {
  const { items, seen, total } = lookedAt(contents, events);
  return {
    step: 'looking', title: 'Looking at this computer', sub, items,
    says: <p role="status" className="break-words text-[15px] text-muted-foreground">{waitsFor ?? 'Finding out what is here already'}</p>,
    // As high as what comes in their place, so that the apps keep their size.
    below: (
      <>
        <Legend keep chosen={null} onChoose={() => {}} entries={seen > 0 ? [{ id: 'seen', count: seen, label: total > 0 ? `of ${appCount(total)} looked at` : 'looked at', mark: 'solid', fixed: true }] : []} />
        {!!contents?.data.settingsApps.length && <div className="mt-2 h-11 lg:mt-3" />}
        <StepButtons low={about && <div data-stays>{about}</div>}>
          {/* As large as the button that comes here. Its words are no text of the page. */}
          <span aria-hidden="true" data-label={`Install ${appCount(total)}`} className="invisible inline-flex h-11 px-7 text-[16px] font-semibold before:content-[attr(data-label)] lg:h-12" />
        </StepButtons>
      </>
    ),
  };
}

/** An app of the setup that this run does not install. Nothing asks about it while the run works. */
export function besideRun(row: AppRow): BoardItem {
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
  /** What the engine waits for. The app at work waits too, and its line says so. */
  waits?: string | null;
  /** The engine is still at the apps, so between two of them the last one stands there. */
  atApps?: boolean;
  /** What the engine says, line by line. */
  steps?: ReactNode;
  children?: ReactNode;
}

/** How far a run is. Every number and state is what the engine said, and nothing is guessed. */
export function runWork({ title, sub, rows, others = [], order, now, waits, atApps, steps, children }: Run): BoardWork {
  const ended = atApps ? rows.filter((row) => isFinished(row) && row.at !== undefined && row.word) : [];
  const busy = rows.find(({ state }) => state === 'busy');
  const items = new Map([...rows.map(runItem), ...others].map((item) => [item.key, item]));
  return {
    step: 'working', title, busy: busy?.key, readable: true,
    progress: { done: rows.filter(isFinished).length, total: rows.length, isAtWork: !!busy },
    sub: sub ?? (rows.length > 0 ? <span className="tabular-nums">{rows.filter(isFinished).length} of {appCount(rows.length)}</span> : undefined),
    items: order ? order.flatMap((key) => items.get(key) ?? []) : [...items.values()],
    steps,
    below: (
      <>
        <NowCard busy={busy && waits ? { ...busy, word: waits } : busy} last={ended.sort((a, b) => b.at! - a.at!)[0]} text={now} />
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
  /** The apps of the run that stopped, as far as the engine told of them. Absent when none began. */
  ran?: readonly RunRow[];
  children: ReactNode;
}

/** The board after a look or a run that did not go through. No app leaves its place, and what is installed keeps its tick. */
export function stoppedWork({ title, sub, rows, ran, children }: Stopped): BoardWork {
  const runs = new Map(ran?.map((row) => [row.key, row.state === 'busy' ? { ...row, state: 'waiting' as const } : row]));
  const installed = [...runs.values()].filter(({ state }) => state === 'done').length;
  return {
    step: 'error', title, sub,
    items: trayOrder(rows).map((row) => { const own = runs.get(row.key); return own ? runItem(own) : ran ? besideRun(row as AppRow) : boardItem(row); }),
    below: (
      <>
        {installed > 0 && (
          <Legend
            label="What came before it stopped" chosen={null} onChoose={() => {}}
            entries={[
              { id: 'installed', count: installed, label: 'installed', mark: 'solid', fixed: true },
              ...(runs.size > installed ? [{ id: 'open', count: runs.size - installed, label: 'not installed yet', mark: 'soft' as const, fixed: true }] : []),
            ]}
          />
        )}
        {children}
      </>
    ),
  };
}
