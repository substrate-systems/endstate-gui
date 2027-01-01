import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { FactLine } from '../board/fact-line';
import { KindChips, Legend, StepHeading, Tools, type Kind, type View } from '../board/parts';
import { edgeOf, useIsOldRoom, useRoom } from '../board/room';
import { fitIcons } from '../board/fit';
import { AppIcons, AppList, isFew } from '../board/tray';
import { PARTS_TITLE } from '@/lib/app-part';
import type { BoardGroup, BoardItem } from '../board/item';
import { appCount, appDifferences, boardItem, groupTitle, countsOf, isCounted, listItem, listOrder, LIST_ORDER, placeOf, trayOrder, type CountId, type SetupRow } from './rows';
import { SetupCard } from './setup-card';

/** What a count is about, and what a press leads to. Each is true before a run and after it. */
const ABOUT: Partial<Record<CountId, { text: (system: string) => string; press?: string }>> = {
  here: { text: () => 'This computer has them already. They stay as they are' },
  look: { text: () => 'They come from an unusual place. None comes without your tick', press: 'See where they come from' },
  unchecked: { text: () => 'Endstate could not look at these. The setup tries them all the same', press: 'See why' },
  replace: { text: (system) => `They don’t run on ${system} as they are. Pick what replaces each one` },
  licence: { text: () => 'They aren’t open source. You accept each licence yourself', press: 'See the licences' },
  setup: { text: () => 'Something has to be set up once on this computer before these can come' },
  self: { text: () => 'Endstate can’t install these. It shows you where to get them', press: 'See how to get them' },
  behind: { text: (system) => `${system} doesn’t need them, or there is no match`, press: 'See why' },
  unknown: { text: () => 'Endstate can’t install these, and does not know what replaces them', press: 'See why' },
  absent: { text: (system) => `${system} doesn’t need them, or there is no match`, press: 'See why' },
  out: { text: () => 'You turned these off' },
  installed: { text: () => 'Installed and checked' },
  failed: { text: () => 'These didn’t install. Try them again', press: 'See why' },
  noyes: { text: () => 'They were not installed without your yes. Endstate can ask again' },
  left: { text: () => 'These did not come as you asked', press: 'See what you can do' },
  unclear: { text: () => 'Endstate did not say how these ended. They can be here or not' },
  flawed: { text: () => 'They are here, but their installer reported a problem', press: 'See why' },
  restart: { text: () => 'They are installed. Restart the computer to finish' },
};

/** The card belongs to the element that opened it: a tile, or a button with the same app elsewhere on the page. */
export interface OpenApp { key: string; at: 'app' | 'left' }

/** A list of its own about one count, or about everything that is left for the person. */
export type Topic = CountId;

interface ViewState { search: string; view: View; kind: Kind; filter: string | null; open: OpenApp | null; topic: Topic | null }

export interface AppsView {
  search: string;
  view: View;
  kind: Kind;
  filter: CountId | null;
  open: OpenApp | null;
  topic: Topic | null;
  found: ReadonlySet<string>;
  set: (change: Partial<ViewState>) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

/** What the search looks at: the names and the facts of an app, and of those that come with it. */
const textsOf = (row: SetupRow): string[] => [row.name, row.replacement?.original ?? '', ...row.lines.map(({ text }) => text), ...(row.also ?? []).flatMap(textsOf)];

/** The search, the filter and the open card of a screen that shows the apps of a setup. `onTopic`: how to leave the list of one count, for the button Back. */
export function useAppsView(rows: SetupRow[], onTopic?: (leave: (() => void) | null) => void): AppsView {
  const [state, setState] = useState<ViewState>({ search: '', view: 'icons', kind: 'all', filter: null, open: null, topic: null });
  const { search, view, kind } = state;
  // A filter ends when nothing is left in it.
  const filter = view === 'icons' && rows.some((row) => isCounted(row, state.filter as CountId)) ? (state.filter as CountId) : null;
  const words = search.trim().toLowerCase();
  const found = useMemo(() => new Set(rows
    .filter((row) => (!filter || isCounted(row, filter)) && (view === 'icons' || kind === 'all' || !!row.part === (kind === 'part')) && (!words || textsOf(row).some((text) => text.toLowerCase().includes(words))))
    .map((row) => row.key)), [rows, filter, words, view, kind]);
  const set: AppsView['set'] = (change) => setState((now) => ({ ...now, ...change }));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || state.open) return;
    if (state.topic) set({ topic: null });
    else if (filter) set({ filter: null });
  };
  const { topic } = state;
  useEffect(() => {
    onTopic?.(topic === null ? null : () => setState((now) => ({ ...now, topic: null, open: null })));
    return () => onTopic?.(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each list
  }, [topic]);
  return { search, view, kind, filter, open: state.open, topic, found, set, onKeyDown };
}

interface AppsHeadingProps {
  apps: AppsView;
  rows: readonly SetupRow[];
  sub: ReactNode;
  system: string;
  step: string;
  /** More than usual stands above the buttons. */
  crowded?: boolean;
  /** Turns apps on again that the person turned off. */
  onTurnOn?: (rows: SetupRow[]) => void;
  children: ReactNode;
}

const MANY_FOUND = 3;

/** The heading, with one line about what is in view, and beside it the way to what the line is about. */
export function AppsHeading({ apps, rows, sub, system, step, crowded, onTurnOn, children }: AppsHeadingProps) {
  const { small, close } = useRoom();
  const differences = appDifferences(rows);
  const { search, filter, found } = apps;
  const off = filter === 'out' && onTurnOn ? rows.filter((row) => row.group === 'out' && row.ticked === false) : [];
  let line = differences && typeof sub === 'string' ? <>{sub}{sub && '. '}<span data-app-differences>{differences}</span></> : sub;
  if (search.trim()) {
    const names = rows.filter(({ key }) => found.has(key)).map(({ name }) => name);
    line = names.length === 0 ? `No app called “${search.trim()}” here` : `${appCount(names.length)} found${names.length <= MANY_FOUND ? `: ${names.join(', ')}` : ''}`;
  } else if (filter) {
    line = <FactLine
      text={ABOUT[filter]?.text(system) ?? sub}
      act={off.length > 0
        ? { label: off.length === 1 ? 'Turn it back on' : 'Turn them back on', onPress: () => { apps.set({ filter: null }); onTurnOn!(off); } }
        : { label: ABOUT[filter]?.press ?? 'See them as a list', onPress: () => apps.set({ topic: filter }) }}
    />;
  } else if (apps.view === 'list') line = 'Click an app to open it';
  return (
    <StepHeading step={step} sub={line} small={close || (crowded && small)}>{children}</StepHeading>
  );
}

/** The apps while Endstate works with them. There is nothing to press then, and each keeps its place. */
export interface AppsAtWork {
  items: BoardItem[];
  /** The app at work, by key. */
  busy?: string;
  readable?: boolean;
  /** The person can search the apps already, and see them as a list. */
  canSearch?: boolean;
  /** The list of the steps is open, and takes a part of the room. */
  isLow?: boolean;
  /** The engine installs. All apps are in sight then, in a frame that stands close around them. */
  isRun?: boolean;
}

interface SetupAppsProps {
  rows: SetupRow[];
  apps: AppsView;
  work?: AppsAtWork;
  /** What the counts are about, for a screen reader. */
  label: string;
  /** The engine looks again, so no tick and no answer takes a press. */
  busy?: boolean;
  /** Apps that Endstate works on meanwhile, by key. */
  atWork?: ReadonlySet<string>;
  /** Apps that are here and still need the person, by key. */
  marked?: ReadonlySet<string>;
  onTick?: (rows: SetupRow[], on: boolean) => void;
  onChoose?: (row: SetupRow, id: string) => void;
  onOpenLink?: (link: string) => void;
  onCheckAgain?: (row: SetupRow) => void;
  /** The switch for the settings of one app, in its card. */
  bringOf?: (row: SetupRow) => { on: boolean; onChange: (on: boolean) => void } | undefined;
}

/** What the open list of the steps takes of the frame, and how much stays for the apps in any case. */
const STEPS_HEIGHT = 96;
const LOW_TRAY = 112;

/**
 * The height of the frame. While Endstate works it does not change, so that no app moves. On the board it is always
 * what the page leaves over, so that nothing below the apps goes behind the buttons.
 */
function useKeptHeight(isBoard: boolean) {
  const { width, height, page } = useRoom();
  const kept = useRef<{ width: number; height: number; page: number } | null>(null);
  const wasBoard = useRef(false);
  const last = kept.current?.width === width && kept.current.page === page ? kept.current.height : undefined;
  // The room of the first render as a board is still that of the view before it.
  const now = !isBoard ? last : wasBoard.current ? height : last ?? height;
  useEffect(() => {
    if (isBoard) kept.current = { width, height: now!, page };
    wasBoard.current = isBoard;
  });
  return now;
}

/** A run needs less room besides the apps than the page before it. Its icons take that room when they are so much larger then. */
const WORTH_A_MOVE = 1.1;

/** The height of the frame in a run. It is decided once, at the start, so that no app moves while Endstate installs. */
function useRunHeight(isRun: boolean, count: number, kept: number | undefined): { height: number | undefined; grew: boolean } {
  const { width, height, page, small, close, isUnknown } = useRoom();
  const isOldRoom = useIsOldRoom();
  const begun = useRef<{ width: number; page: number; height: number; grew: boolean } | null>(null);
  let now = begun.current?.width === width && begun.current.page === page ? begun.current : null;
  if (!now) {
    const fit = (room: number) => fitIcons(count, width - 24, room - edgeOf(small, close), small);
    const grew = kept !== undefined && height > kept && (fit(kept).scrollHeight !== null || fit(height).size >= fit(kept).size * WORTH_A_MOVE);
    now = { width, page, grew, height: grew ? height : kept ?? height };
  }
  // The first pass can still have the room of the page before.
  useEffect(() => { begun.current = isRun && !isUnknown && !isOldRoom.current ? now : null; });
  return isRun ? now : { height: kept, grew: false };
}

/** The apps as icons or as a list, their counts, and the card of the open one. These are the children of a `Column`. */
export function SetupApps({ rows, apps, work, label, busy, atWork, marked, onTick, onChoose, onOpenLink, onCheckAgain, bringOf }: SetupAppsProps) {
  const { view, kind, filter, found, set } = apps;
  const items = useMemo(() => trayOrder(rows).map(boardItem).map((item): BoardItem => (atWork?.has(item.key) ? { ...item, look: 'busy' } : marked?.has(item.key) ? { ...item, look: 'look' } : item)), [rows, atWork, marked]);
  const kept = useKeptHeight(!work && view === 'icons');
  const { small, close, height: left } = useRoom();
  const run = useRunHeight(!!work?.isRun, work?.items.length ?? 0, kept);
  // The list of the steps is open by the wish of the person, and takes a part of the room.
  const height = !work?.isLow || run.height === undefined ? run.height : run.grew ? left : Math.max(LOW_TRAY, run.height - STEPS_HEIGHT);
  const trayClass = close ? 'mt-2 lg:mt-2.5' : 'mt-2.5 lg:mt-3';
  if (work?.canSearch) {
    const words = apps.search.trim().toLowerCase();
    const inView = words ? work.items.filter(({ name }) => name.toLowerCase().includes(words)) : work.items;
    return (
      <>
        <Tools search={apps.search} onSearch={isFew(work.items.length, small) && !apps.search ? undefined : (search) => set({ search })} view={view} onView={(next) => set({ view: next, filter: null })} />
        <div data-tray className={trayClass}>
          {view === 'icons'
            ? work.items.length > 0 && <AppIcons height={kept} items={work.items} slots={work.items.length} follow={work.busy} shown={words ? new Set(inView.map(({ key }) => key)) : null} openKey={null} />
            : <AppList groups={[{ id: 'save', title: `In this save, ${inView.length}`, items: inView }]} openKey={null} />}
        </div>
      </>
    );
  }
  if (work) {
    return (
      <>
        <div className="h-[18px] lg:h-[26px]" />
        <div data-tray className="mt-2.5 lg:mt-3">{work.items.length > 0 && <AppIcons height={height} items={work.items} slots={work.items.length} hugs={work.isRun} readable={work.readable} follow={work.busy} shown={null} openKey={null} onOpen={() => {}} />}</div>
      </>
    );
  }
  if (rows.length === 0) return null;

  const inView = rows.filter((row) => found.has(row.key));
  const ticked = (row: SetupRow) => row.ticked !== undefined;
  // What asks something of the person comes first, then what comes by itself, then what stays behind.
  const groups: BoardGroup[] = view === 'icons' ? [] : [
    ...LIST_ORDER.flatMap((group): BoardGroup[] => {
      const all = inView.filter((row) => !(row.part && kind === 'all') && placeOf(row) === group);
      if (all.length === 0) return [];
      const kept = all.filter((row) => row.group === group).length;
      // An unusual place wants a look at each, so nothing ticks that group at once.
      const canAll = !!onTick && all.length > 1 && all.every(ticked) && group === 'ready';
      return [{
        id: group, title: `${groupTitle(group)}, ${kept === all.length ? kept : `${kept} of ${all.length}`}`, items: listOrder(all).map(listItem),
        all: canAll ? { label: kept === all.length ? 'Turn all off' : 'Turn all on', onPress: () => onTick(all, kept < all.length) } : undefined,
      }];
    }),
    ...(kind === 'all' && inView.some(({ part }) => part) ? [{ id: 'parts', title: `${PARTS_TITLE}, ${inView.filter(({ part }) => part).length}`, items: listOrder(inView.filter(({ part }) => part)).map(listItem) }] : []),
  ];
  const openTile = (key: string) => set({ open: { key, at: 'app' } });

  return (
    <>
      <Tools search={apps.search} onSearch={isFew(rows.length, small) && !apps.search ? undefined : (search) => set({ search })} view={view} onView={(next) => set({ view: next, filter: null })}>
        {view === 'list' && rows.some(({ part }) => part) && rows.some(({ part }) => !part) && <KindChips kind={kind} onKind={(next) => set({ kind: next })} />}
      </Tools>
      <div data-tray className={trayClass}>
        {view === 'icons'
          ? <AppIcons height={height} items={items} shown={filter || apps.search.trim() ? found : null} openKey={apps.open?.key ?? null} onOpen={openTile} />
          : <AppList groups={groups} openKey={apps.open?.key ?? null} onOpen={openTile} busy={busy} onTick={onTick && ((key) => { const row = rows.find((one) => one.key === key); if (row) onTick([row], !row.ticked); })} />}
      </div>
      {view === 'icons' && <Legend label={label} entries={countsOf(rows, filter)} chosen={filter} onChoose={(id) => set({ filter: id })} />}
      <OpenCard rows={rows} apps={apps} busy={busy} onTick={onTick} onChoose={onChoose} onOpenLink={onOpenLink} onCheckAgain={onCheckAgain} bringOf={bringOf} />
    </>
  );
}

/** The card of the open app, beside the tile or the button that opened it. */
export function OpenCard({ rows, apps, busy, onTick, onChoose, onOpenLink, onCheckAgain, bringOf }: Pick<SetupAppsProps, 'rows' | 'apps' | 'busy' | 'onTick' | 'onChoose' | 'onOpenLink' | 'onCheckAgain' | 'bringOf'>) {
  const open = rows.find((row) => row.key === apps.open?.key);
  if (!open) return null;
  const { at } = apps.open!;
  return (
    <SetupCard
      row={open}
      busy={busy}
      onTick={onTick && ((row, on) => onTick([row], on))}
      onChoose={onChoose}
      onOpenLink={onOpenLink}
      onCheckAgain={onCheckAgain && (() => { apps.set({ open: null }); onCheckAgain(open); })}
      bring={bringOf?.(open)}
      anchor={() => Array.from(document.querySelectorAll<HTMLElement>(`[data-${at}]`)).find((tile) => tile.dataset[at] === open.key) ?? null}
      onClose={() => apps.set({ open: null })}
    />
  );
}
