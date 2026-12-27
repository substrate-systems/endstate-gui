import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Pill } from '@/components/ui/pill';
import { Legend, StepHeading, Tools, type View } from '../board/parts';
import { useRoom } from '../board/room';
import { AppIcons } from '../board/tray';
import { appDifferences, boardItem, GROUP_IDS, groupTitle, legendOf, listOrder, placeOf, trayOrder, type SetupGroup, type SetupRow } from './rows';
import { SetupCard } from './setup-card';
import { SetupList, type SetupListGroup } from './setup-list';

/** What a count is about, and what a press leads to. Each is true before a run and after it. */
const ABOUT: Partial<Record<SetupGroup, { text: (system: string) => string; press?: string }>> = {
  here: { text: () => 'This computer has them already. They stay as they are.' },
  look: { text: () => 'They come from an unusual place. None comes without your tick.', press: 'See where they come from' },
  unchecked: { text: () => 'Endstate could not look at these. The setup tries them all the same.', press: 'See why' },
  replace: { text: (system) => `They don’t run on ${system} as they are. You pick what replaces each one.`, press: 'See the options' },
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
export function AppsHeading({ apps, rows, sub, system, step, dryRun, crowded, children }: { apps: AppsView; rows: readonly SetupRow[]; sub: ReactNode; system: string; step: 'ready' | 'result'; dryRun?: boolean; /** More than usual stands above the buttons. */ crowded?: boolean; children: ReactNode }) {
  const { small } = useRoom();
  const differences = appDifferences(rows, step === 'result' && !dryRun);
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

interface SetupAppsProps {
  rows: SetupRow[];
  apps: AppsView;
  /** What the counts are about, for a screen reader. */
  label: string;
  /** The engine looks again, so no tick and no answer takes a press. */
  busy?: boolean;
  onTick?: (rows: SetupRow[], on: boolean) => void;
  onChoose?: (row: SetupRow, id: string) => void;
  onOpenLink?: (link: string) => void;
}

/** The apps as icons or as a list, their counts, and the card of the open one. These are the children of a `Column`. */
export function SetupApps({ rows, apps, label, busy, onTick, onChoose, onOpenLink }: SetupAppsProps) {
  const { view, filter, found, set } = apps;
  const items = useMemo(() => trayOrder(rows).map(boardItem), [rows]);
  if (rows.length === 0) return null;

  const groups: SetupListGroup[] = GROUP_IDS.flatMap((group) => {
    const all = rows.filter((row) => placeOf(row) === group && found.has(row.key));
    if (all.length === 0) return [];
    const kept = all.filter((row) => row.group === group).length;
    // An unusual place wants a look at each, so nothing ticks that group at once.
    const canAll = !!onTick && all.length > 1 && all.every((row) => row.ticked !== undefined) && group === 'ready';
    return [{
      id: group, title: `${groupTitle(group)}, ${kept === all.length ? kept : `${kept} of ${all.length}`}`, rows: listOrder(all),
      all: canAll ? { label: kept === all.length ? 'Leave all out' : 'Tick all', onPress: () => onTick(all, kept < all.length) } : undefined,
    }];
  });
  const open = rows.find((row) => row.key === apps.open?.key);
  const openTile = (key: string) => set({ open: { key, at: 'app' } });

  return (
    <>
      <Tools search={apps.search} onSearch={(search) => set({ search })} view={view} onView={(next) => set({ view: next })}>
        {view === 'icons' && (
          <Pill onClick={() => set({ view: 'list' })} className="border-foreground/15 px-3.5 py-1.5 text-[14px] text-foreground hover:bg-foreground/[0.07]">
            {(filter && ABOUT[filter]?.press) ?? 'See packages and sources'}
          </Pill>
        )}
      </Tools>
      <div data-tray className="mt-2.5 lg:mt-3">
        {view === 'icons'
          ? <AppIcons items={items} shown={filter || apps.search.trim() ? found : null} openKey={apps.open?.key ?? null} onOpen={openTile} />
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
