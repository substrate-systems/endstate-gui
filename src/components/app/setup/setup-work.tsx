/** What stands on the board of a setup while Endstate looks at the computer, and while it installs. */

import type { ReactNode } from 'react';
import { isPart } from '@/lib/app-part';
import type { AppEvent } from '@/lib/apply-utils';
import { iconOf } from '@/lib/known-apps';
import type { SaveContents } from '@/lib/save-contents';
import { plainName } from '@/lib/setup-text';
import type { BoardItem } from '../board/item';
import { Legend, StepButtons } from '../board/parts';
import { needsSetup, type AppRow } from './app-rows';
import { appCount, boardItem, isInRun } from './rows';
import type { BoardWork } from './setup-board';
import { isFinished, NowCard, runItem, Steps, type RunRow } from './setup-progress';

const lower = (text: string) => text.toLowerCase();
const byName = (a: BoardItem, b: BoardItem) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

/** The apps of the save. Each is dim until the engine said something about it. Without the save there are only those of the engine. */
export function lookedAt(contents: SaveContents | undefined, events: readonly AppEvent[]): { items: BoardItem[]; seen: number } {
  const apps = events.filter(({ kind }) => !kind || kind === 'app');
  if (!contents) {
    const items = new Map(apps.map(({ app, ref, name }): [string, BoardItem] => {
      const shown = plainName(name, app);
      return [app, { key: app, name: shown, spoken: shown, look: 'plain', icon: iconOf({ refs: [ref, app], name: shown }) }];
    }));
    return { items: [...items.values()], seen: items.size };
  }
  const said = new Set(apps.flatMap(({ app, ref, name }) => [app, ref, name]).flatMap((text) => (text ? [lower(text)] : [])));
  const items = contents.apps
    .map(({ key, name, icon, refs }): BoardItem & { part: boolean } => ({ part: isPart(name, ...refs), key, name, icon, spoken: name, look: [key, name, ...refs].some((text) => said.has(lower(text))) ? 'plain' : 'wait' }))
    .sort((a, b) => Number(a.part) - Number(b.part) || byName(a, b));
  return { items, seen: items.filter(({ look }) => look === 'plain').length };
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
  const { items, seen } = lookedAt(contents, events);
  const total = contents ? items.length : 0;
  return {
    step: 'looking', title: 'Looking at this computer', sub, items,
    says: <p role="status" className="break-words text-[15px] text-muted-foreground">{waitsFor ?? 'Finding out what is here already'}</p>,
    // As high as what comes in their place, so that the apps keep their size.
    below: (
      <>
        <Legend keep chosen={null} onChoose={() => {}} entries={seen > 0 ? [{ id: 'seen', count: seen, label: total > 0 ? `of ${appCount(total)} looked at` : 'looked at', dot: 'solid', fixed: true }] : []} />
        {!!contents?.data.settingsApps.length && <div className="mt-2 h-[46px] lg:mt-3.5" />}
        <StepButtons>
          {/* As large as the button that comes here. Its words are no text of the page. */}
          <span aria-hidden="true" data-label={`Install ${appCount(total)}`} className="invisible inline-flex h-11 px-7 text-[16px] font-semibold before:content-[attr(data-label)] lg:h-12" />
          {about && <div className="flex justify-center lg:basis-full">{about}</div>}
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
  /** The apps that the run installs. */
  rows: readonly RunRow[];
  /** The other apps of the setup, in their places on the board. */
  others?: readonly BoardItem[];
  /** All of them in the order of the board, by key. */
  order?: readonly string[];
  /** What happens when no app is at work, for example "Getting ready". */
  now?: string;
  /** The engine is still at the apps, so between two of them the last one stands there. */
  atApps?: boolean;
  /** What the engine says, line by line. */
  steps?: ReactNode;
  children?: ReactNode;
}

/** How far a run is. Every number and state is what the engine said, and nothing is guessed. */
export function runWork({ title, rows, others = [], order, now, atApps, steps, children }: Run): BoardWork {
  const ended = atApps ? rows.filter((row) => isFinished(row) && row.at !== undefined && row.word) : [];
  const busy = rows.find(({ state }) => state === 'busy');
  const items = new Map([...rows.map(runItem), ...others].map((item) => [item.key, item]));
  return {
    step: 'working', title, busy: busy?.key, readable: true,
    sub: rows.length > 0 ? <span className="tabular-nums">{rows.filter(isFinished).length} of {appCount(rows.length)}</span> : undefined,
    items: order ? order.flatMap((key) => items.get(key) ?? []) : [...items.values()],
    below: (
      <>
        <NowCard busy={busy} last={ended.sort((a, b) => b.at! - a.at!)[0]} text={now} />
        {children}
        {steps && <Steps>{steps}</Steps>}
      </>
    ),
  };
}
