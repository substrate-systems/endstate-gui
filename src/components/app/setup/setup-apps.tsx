import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Pill } from '@/components/ui/pill';
import { Legend, StepHeading, Tools, type View } from '../board/parts';
import { useRoom } from '../board/room';
import { AppIcons } from '../board/tray';
import { PARTS_TITLE } from '@/lib/app-part';
import type { BoardItem } from '../board/item';
import { appDifferences, boardItem, GROUP_IDS, groupTitle, legendOf, listOrder, placeOf, trayOrder, type SetupGroup, type SetupRow } from './rows';
import { SetupCard } from './setup-card';
import { SetupList, type SetupListGroup } from './setup-list';
import { ProgressLine } from './progress-line';

/** What a count is about, and what a press leads to. Each is true before a run and after it. */
const ABOUT: Partial<Record<SetupGroup, { text: (system: string) => string; press?: string }>> = {
  here: { text: () => 'This computer has them already. They stay as they are.' },
  look: { text: () => 'They come from an unusual place. None comes without your tick.', press: 'See where they come from' },
  unchecked: { text: () => 'Endstate could not look at these. The setup tries them all the same.', press: 'See why' },
  replace: { text: () => 'None of these comes before you choose what to install', press: 'See the options' },
  licence: { text: () => 'They aren’t open source. You accept each licence yourself.', press: 'See the licences' },
  setup: { text: () => 'Something has to be set up once on this computer before these can come' },
  self: { text: () => 'Endstate can’t install these by itself', press: 'See how' },
  behind: { text: (system) => `They aren’t for ${system}, or it doesn’t need them`, press: 'See why' },
  unknown: { text: () => 'Endstate can’t install these, and does not know what replaces them', press: 'See why' },
  absent: { text: () => 'This run did not bring them', press: 'See why' },
  failed: { text: () => 'Something went wrong with each of them', press: 'See why' },
  noyes: { text: () => 'They were not installed. Their installer needs your yes.' },
  unclear: { text: () => 'Endstate did not say how these ended. They can be here or not.' },
  flawed: { text: () => 'They are here, but their installer reported a problem', press: 'See why' },
  restart: { text: () => 'They are installed. Restart the computer to finish.' },
};

/** The card belongs to the element that opened it: a tile, or a button with the same app elsewhere on the page. */
export interface OpenApp { key: string; at: 'app' | 'left' }

export interface AppsView {
  search: string;
  view: View;
  filter: SetupGroup | null;
  open: OpenApp | null;
  found: ReadonlySet<string>;
  set: (change: Partial<{ search: string; view: View; filter: string | null; open: OpenApp | null }>) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

/** What the search looks at: the names and the facts of an app, and of those that come with it. */
const textsOf = (row: SetupRow): string[] => [row.name, row.replacement?.original ?? '', ...row.lines.map(({ text }) => text), ...(row.also ?? []).flatMap(textsOf)];

/** The search, the filter and the open card of a screen that shows the apps of a setup. */
export function useAppsView(rows: SetupRow[]): AppsView {
  const [state, setState] = useState<{ search: string; view: View; filter: string | null; open: OpenApp | null }>({ search: '', view: 'icons', filter: null, open: null });
  const { search, view } = state;
  // A filter ends when nothing is left in it.
  const isIn = (row: SetupRow, group: string | null) => row.group === group || (view === 'list' && placeOf(row) === group);
  const filter = rows.some((row) => isIn(row, state.filter)) ? (state.filter as SetupGroup) : null;
  const words = search.trim().toLowerCase();
  const found = useMemo(() => new Set(rows
    // In the list a row stays while the person is at it, also when their tick moves the app to another count.
    .filter((row) => (!filter || row.group === filter || (view === 'list' && placeOf(row) === filter)) && (!words || textsOf(row).some((text) => text.toLowerCase().includes(words))))
    .map((row) => row.key)), [rows, filter, words, view]);
  const set: AppsView['set'] = (change) => setState((now) => ({ ...now, ...change }));
  const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && !state.open && filter) set({ filter: null }); };
  return { search, view, filter, open: state.open, found, set, onKeyDown };
}

/** The heading, with one line about what is in view. In the list it is small, because the list needs the room. */
export function AppsHeading({ apps, rows, sub, system, step, crowded, children }: { apps: AppsView; rows: readonly SetupRow[]; sub: ReactNode; system: string; step: string; /** More than usual stands above the buttons. */ crowded?: boolean; children: ReactNode }) {
  const { small } = useRoom();
  const differences = appDifferences(rows);
  let line = sub;
  if (apps.search.trim() && apps.found.size === 0) line = 'No app has this name';
  else if (apps.filter && ABOUT[apps.filter]) line = ABOUT[apps.filter]!.text(system);
  return (
    <StepHeading step={step} sub={line} small={apps.view === 'list' || (crowded && small)}
      afterSub={differences && <p data-app-differences className="mt-1.5 text-[14px] font-medium text-muted-foreground">{differences}</p>}
    >
      {children}
    </StepHeading>
  );
}

/** The apps while Endstate works with them. There is nothing to press then, and each keeps its place. */
export interface AppsAtWork {
  items: BoardItem[];
  /** The app at work, by key. */
  busy?: string;
  readable?: boolean;
  /** In the place of the search. */
  says?: ReactNode;
  /** How many of the apps the engine has finished. */
  progress?: { done: number; total: number; isAtWork: boolean };
}

interface SetupAppsProps {
  rows: SetupRow[];
  apps: AppsView;
  work?: AppsAtWork;
  /** What the counts are about, for a screen reader. */
  label: string;
  /** The engine looks again, so no tick and no answer takes a press. */
  busy?: boolean;
  onTick?: (rows: SetupRow[], on: boolean) => void;
  onChoose?: (row: SetupRow, id: string) => void;
  onOpenLink?: (link: string) => void;
}

/**
 * The height of the frame. It does not shrink when a line below the apps opens, or when the run starts, so that
 * no app moves. The page scrolls then. Undefined until the first board has its size.
 */
function useKeptHeight(isBoard: boolean) {
  const { width, height, page } = useRoom();
  const kept = useRef<{ width: number; height: number; page: number; isMeasured: boolean } | null>(null);
  const wasBoard = useRef(false);
  const last = kept.current?.width === width && kept.current.page === page && (kept.current.isMeasured || !isBoard) ? kept.current.height : undefined;
  // The room of the first render as a board is still that of the view before it.
  const now = !isBoard ? last : wasBoard.current ? Math.max(height, last ?? 0) : last ?? height;
  useEffect(() => {
    if (isBoard) kept.current = { width, height: now!, page, isMeasured: wasBoard.current || last !== undefined };
    wasBoard.current = isBoard;
  });
  return now;
}

/** The apps as icons or as a list, their counts, and the card of the open one. These are the children of a `Column`. */
export function SetupApps({ rows, apps, work, label, busy, onTick, onChoose, onOpenLink }: SetupAppsProps) {
  const { view, filter, found, set } = apps;
  const items = useMemo(() => trayOrder(rows).map(boardItem), [rows]);
  const height = useKeptHeight(!work && view === 'icons');
  if (work) {
    return (
      <>
        {work.says ? <div className="mt-3 flex h-10 items-center justify-center text-center lg:mt-5">{work.says}</div> : <div className="flex h-[18px] items-end justify-center lg:h-[26px]">{work.progress && work.progress.total > 0 && <ProgressLine {...work.progress} />}</div>}
        <div data-tray className="mt-2.5 lg:mt-3">{work.items.length > 0 && <AppIcons height={height} items={work.items} slots={work.items.length} dense={!!work.progress} readable={work.readable} follow={work.busy} shown={null} openKey={null} onOpen={() => {}} />}</div>
      </>
    );
  }
  if (rows.length === 0) return null;

  const inView = rows.filter((row) => found.has(row.key));
  const own = inView.filter(({ part }) => !part);
  const parts = inView.filter(({ part }) => part);
  const groups: SetupListGroup[] = GROUP_IDS.flatMap((group) => {
    const all = own.filter((row) => placeOf(row) === group);
    if (all.length === 0) return [];
    const kept = all.filter((row) => row.group === group).length;
    // An unusual place wants a look at each, so nothing ticks that group at once.
    const canAll = !!onTick && all.length > 1 && all.every((row) => row.ticked !== undefined) && group === 'ready';
    return [{
      id: group, title: `${groupTitle(group)}, ${kept === all.length ? kept : `${kept} of ${all.length}`}`, rows: listOrder(all),
      all: canAll ? { label: kept === all.length ? 'Leave all out' : 'Tick all', onPress: () => onTick(all, kept < all.length) } : undefined,
    }];
  });
  if (parts.length > 0) groups.push({ id: 'parts', title: `${PARTS_TITLE}, ${parts.length}`, rows: listOrder(parts), isMixed: true });
  const open = rows.find((row) => row.key === apps.open?.key);
  const openTile = (key: string) => set({ open: { key, at: 'app' } });

  return (
    <>
      <Tools search={apps.search} onSearch={(search) => set({ search })} view={view} onView={(next) => set({ view: next })}>
        {view === 'icons' && filter && (
          <Pill onClick={() => set({ view: 'list' })} className="border-foreground/15 px-3.5 py-1.5 text-[14px] text-foreground hover:bg-foreground/[0.07]">
            {ABOUT[filter]?.press ?? 'See them as a list'}
          </Pill>
        )}
      </Tools>
      <div data-tray className="mt-2.5 lg:mt-3">
        {view === 'icons'
          ? <AppIcons height={height} items={items} shown={filter || apps.search.trim() ? found : null} openKey={apps.open?.key ?? null} onOpen={openTile} />
          : <SetupList groups={groups} openKey={apps.open?.key ?? null} onOpen={openTile} busy={busy} onTick={onTick && ((row, on) => onTick([row], on))} />}
      </div>
      <Legend label={label} entries={legendOf(rows, filter)} chosen={filter} onChoose={(id) => set({ filter: id })} />
      {open && (
        <SetupCard
          row={open}
          busy={busy}
          onTick={onTick && ((row, on) => onTick([row], on))}
          onChoose={onChoose}
          onOpenLink={onOpenLink}
          anchor={() => Array.from(document.querySelectorAll<HTMLElement>(`[data-${apps.open!.at}]`)).find((tile) => tile.dataset[apps.open!.at] === open.key) ?? null}
          onClose={() => set({ open: null })}
        />
      )}
    </>
  );
}
