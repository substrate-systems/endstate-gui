import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { PARTS_TITLE, partsLast } from '@/lib/app-part';
import type { KnownRow, KnownSave } from '@/lib/save-known';
import { keptOf, put, putSettings, type LeftOut } from '@/lib/save-choices';
import type { SaveRowKind } from '@/lib/save-model';
import { NON_APP_SETTINGS_KINDS, SETTINGS_GROUP_COPY } from '@/lib/settings-kind';
import { sourceName } from '@/lib/source-names';
import type { AppsSoFar } from '@/lib/apps-so-far';
import type { BoardGroup, BoardItem } from '../board/item';
import { Legend, StepHeading, Tools, type LegendEntry, type View } from '../board/parts';
import { Column } from '../board/room';
import { AppIcons, AppList } from '../board/tray';
import { SaveBox } from './save-box';
import { SaveCard } from './save-card';
import { MoreNotes, SaveLines, type Line } from './save-lines';

/** What stands on the board while the engine looks. */
export interface Looking {
  title: string;
  soFar: AppsSoFar;
  /** What the engine does now, where a line and the search stand later. */
  says: ReactNode;
}

/** What stands on the board while the file is written: the apps go from the tray into it. */
export interface Packing {
  title: string;
  /** The apps that are in the file, by key. */
  packed: ReadonlySet<string>;
  /** The app that goes in, and what the engine does when it writes the save anew. */
  says: ReactNode;
  /** The name of the file, or of the online backup. */
  name: string;
}

/** The apps that stand on the board, and later in the file. */
export const isPacked = (row: KnownRow): boolean => row.state === 'in' && inTray(row);

interface SaveBoardProps {
  /** Null while there is no answer. The board then shows what it can. */
  known: KnownSave | null;
  looking?: Looking;
  packing?: Packing;
  leftOut: LeftOut;
  onLeftOut: (leftOut: LeftOut) => void;
  /** What the look could not say. */
  lines: readonly Line[];
  /** Below the counts: the name of the file and the button. */
  children?: ReactNode;
}

const GROUPS: Array<{ id?: string; kind: SaveRowKind; title: string; isParts?: boolean }> = [
  { kind: 'app', title: 'Apps' },
  { id: 'parts', kind: 'app', title: PARTS_TITLE, isParts: true },
  { kind: 'settings-only', title: 'Settings on their own' },
  ...NON_APP_SETTINGS_KINDS.map((kind) => ({ kind, title: SETTINGS_GROUP_COPY[kind].heading })),
];
const partOf = (row: KnownRow): boolean => row.kind === 'app' && !!row.part;
const inTray = (row: KnownRow) => row.kind === 'app' || row.kind === 'settings-only';

/** Settings that are not saved, or not all. */
const lacks = (row: KnownRow) => row.state === 'lost' || (row.state === 'in' && (row.settings === 'missing' || row.settings === 'part'));
const hasSettings = (row: KnownRow) => row.kind === 'app' && row.settings !== 'none' && row.settings !== 'missing';

/** What a filter lets through. */
function passes(filter: string, row: KnownRow): boolean {
  switch (filter) {
    case 'apps': return row.state === 'in' && row.kind === 'app';
    case 'settings': return row.state === 'in' && hasSettings(row);
    case 'missing': return lacks(row);
    case 'out': return row.state === 'out';
    default: return row.state === 'in' && row.kind === filter;
  }
}

const NOTHING: Pick<KnownSave, 'rows' | 'packages' | 'notes' | 'missingWords' | 'contents'> & { counts: Partial<KnownSave['counts']> } = { rows: [], counts: {}, packages: {}, notes: [], missingWords: '', contents: '' };
const more = (count: number | undefined): boolean => (count ?? 0) > 0;

/** What the file holds, in a few words. */
export const holdsOf = ({ contents, besides }: Pick<KnownSave, 'contents' | 'besides'>): string => [contents, ...besides].filter(Boolean).join(', ');

const foundSoFar = ({ found }: AppsSoFar): LegendEntry[] => (found === null ? [] : [{ id: 'found', count: found, label: 'found', dot: 'solid', fixed: true }]);

/** Everything that the save holds, and what the person can leave out of it. The apps keep their place when the answer comes. */
export function SaveBoard({ known, looking, packing, leftOut, onLeftOut, lines, children }: SaveBoardProps) {
  const { rows, counts, packages, notes, missingWords, contents } = known ?? NOTHING;
  const [view, setView] = useState<View>('icons');
  const [search, setSearch] = useState('');
  const [chosen, setFilter] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  // A new look is a new save, and what a person looked for in the last one is over.
  const [wasLooking, setWasLooking] = useState(!!looking);
  if (wasLooking !== !!looking) {
    setWasLooking(!!looking);
    if (looking) {
      setView('icons');
      setSearch('');
      setFilter(null);
      setOpenKey(null);
    }
  }

  // A filter ends when nothing is left in it, for example after everything came back.
  const filter = chosen && rows.some((row) => passes(chosen, row)) ? chosen : null;
  const missing = rows.filter(lacks).length;
  const words = search.trim().toLowerCase();
  const found = useMemo(
    () => new Set(rows.filter((row) => (!filter || passes(filter, row)) && (!words || row.name.toLowerCase().includes(words) || !!row.package?.toLowerCase().includes(words))).map((row) => row.key)),
    [rows, filter, words],
  );
  const narrowed = !!filter || !!words;

  const items = useMemo(() => new Map(rows.map((row): [string, BoardItem] => {
    return [row.key, {
      key: row.key, name: row.name, letters: row.letters, icon: row.icon, note: row.note, look: row.state === 'in' ? 'plain' : 'out', spoken: [row.name, row.note.toLowerCase()].filter(Boolean).join(', '),
      tick: row.leavable ? { on: row.state === 'in', label: `Save ${row.name}` } : undefined,
    }];
  })), [rows]);
  const itemsOf = (some: KnownRow[]) => some.map((row) => items.get(row.key)!);

  // The tray holds the apps. Settings of the system come in when somebody asks for them, or when there is nothing else.
  const apps = partsLast(rows.filter(inTray), partOf);
  const asked = rows.filter((row) => !inTray(row) && narrowed && found.has(row.key));
  const onlyAsked = asked.length > 0 && !apps.some((row) => found.has(row.key));
  const tray = apps.length === 0 ? rows : onlyAsked ? asked : [...apps, ...asked];

  const packs = packing ? itemsOf(apps.filter(isPacked)).map((item): BoardItem => (packing.packed.has(item.key) ? { ...item, look: 'ghost' } : item)) : [];

  const setAll = (some: KnownRow[], on: boolean) => onLeftOut(some.filter((row) => row.leavable).reduce((ids, row) => put(ids, row.key, on), leftOut));
  const turn = (key: string) => onLeftOut(put(leftOut, key, leftOut.has(key)));

  const groups: BoardGroup[] = GROUPS.flatMap(({ id, kind, title, isParts }) => {
    const all = rows.filter((row) => row.kind === kind && (kind !== 'app' || partOf(row) === !!isParts));
    const some = all.filter((row) => found.has(row.key));
    if (some.length === 0) return [];
    const inSave = all.filter((row) => row.state === 'in').length;
    const every = inSave === all.length;
    const allOn = !all.some((row) => row.leavable && row.state === 'out');
    return [{
      id: id ?? kind,
      title: narrowed ? `${title}, ${some.length}` : `${title}, ${every ? all.length : `${inSave} of ${all.length}`}`,
      items: itemsOf(some),
      all: !narrowed && all.some((row) => row.leavable) ? { label: allOn ? 'Turn all off' : 'Turn all on', onPress: () => setAll(all, !allOn) } : undefined,
    }];
  });

  const legend: LegendEntry[] = [
    ...(more(counts.apps) ? [{ id: 'apps', count: counts.apps!, label: 'to save', dot: 'solid' as const }] : []),
    ...(rows.some(hasSettings) ? [{ id: 'settings', count: counts.withSettings!, label: 'with settings', dot: 'soft' as const }] : []),
    ...(more(counts.settingsOnly) ? [{ id: 'settings-only', count: counts.settingsOnly!, label: counts.settingsOnly === 1 ? 'group of settings' : 'groups of settings', dot: 'soft' as const }] : []),
    ...NON_APP_SETTINGS_KINDS.filter((kind) => more(counts[kind])).map((kind) => ({ id: kind, count: counts[kind]!, label: counts[kind] === 1 ? SETTINGS_GROUP_COPY[kind].singular : SETTINGS_GROUP_COPY[kind].plural, dot: 'soft' as const })),
    ...Object.entries(packages).map(([manager, count]) => ({ id: `packages:${manager}`, count, label: `${sourceName(manager)} ${count === 1 ? 'package' : 'packages'}`, dot: 'soft' as const, fixed: true })),
    ...(missing > 0 ? [{ id: 'missing', count: missing, label: missingWords, dot: 'warn' as const }] : []),
    ...(more(counts.leftOut) ? [{ id: 'out', count: counts.leftOut!, label: 'left out', dot: 'faded' as const }] : []),
  ];

  const filtered = rows.filter((row) => found.has(row.key));
  const withSettings = filtered.filter((row) => row.state === 'in' && row.settingsLeavable);
  const settingsOn = withSettings.some((row) => row.settings !== 'out');
  const canLeave = filtered.filter((row) => row.leavable && row.state === 'in');
  let sub: ReactNode = view === 'list' ? 'Click an app to open it. Its tick leaves it out or brings it back.' : 'Click an app to see what is saved';
  if (looking || packing || rows.length === 0) sub = undefined;
  else if (words && found.size === 0) sub = 'No app has this name';
  else if (filter) {
    const press = filter === 'settings'
      ? withSettings.length === 0 ? null
        : { label: settingsOn ? 'Leave all settings out' : 'Save all settings', run: () => onLeftOut(withSettings.reduce((ids, row) => putSettings(ids, row, !settingsOn), leftOut)) }
      : filter === 'out' ? { label: 'Bring them all back', run: () => { setAll(filtered, true); setFilter(null); } }
        : filter !== 'missing' && canLeave.length > 0 ? { label: canLeave.length === 1 ? 'Leave it out' : `Leave these ${canLeave.length} out`, run: () => { setAll(filtered, false); setFilter(null); } } : null;
    if (press) sub = <Button variant="secondary" size="sm" className="-mb-3 h-7 rounded-full border border-foreground/15 px-4 lg:h-8" onClick={press.run}>{press.label}</Button>;
  }

  const open = openKey === null ? undefined : rows.find((row) => row.key === openKey);
  return (
    <Column
      top
      onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented && !open && filter) setFilter(null); }}
    >
      <StepHeading step={looking ? 'scan' : packing ? 'saving' : 'ready'} sub={sub}>{looking ? looking.title : packing ? packing.title : contents ? `Save ${contents}` : 'Nothing left to save'}</StepHeading>
      {looking || packing ? <div className="flow-root h-[79px] lg:h-[96px]">{(looking ?? packing)!.says}</div> : rows.length > 0 && <Tools search={search} onSearch={setSearch} view={view} onView={setView} />}
      {(looking ? looking.soFar.items : rows).length > 0 && (
        <div data-tray className="mt-2.5 lg:mt-3">
          {looking || packing || view === 'icons'
            ? <AppIcons items={looking ? looking.soFar.items : packing ? packs : itemsOf(tray)} slots={looking ? looking.soFar.slots : packing && packs.length} dense={!!packing} shown={narrowed && !packing ? found : null} openKey={openKey} onOpen={setOpenKey} />
            : <AppList groups={groups} openKey={openKey} onOpen={setOpenKey} onTick={turn} />}
        </div>
      )}
      {packing ? <div className="mt-4 lg:mt-5"><SaveBox name={packing.name} contents={holdsOf(known!)} items={packs} packed={packing.packed.size} /></div> : <Legend keep={!!looking} entries={looking ? foundSoFar(looking.soFar) : legend} chosen={filter} onChoose={setFilter}>
        {!looking && <MoreNotes lines={lines} notes={notes} />}
      </Legend>}
      {!packing && <SaveLines lines={lines} />}
      {children}
      {open && !packing && (
        <SaveCard
          row={open}
          onToggle={(row) => turn(row.key)}
          onToggleSettings={(row) => onLeftOut(putSettings(leftOut, row, row.settings === 'out' || row.isSome))}
          onToggleKept={({ kept }) => kept && onLeftOut(kept.modules.reduce((out, module) => put(out, keptOf(module), !kept.on), leftOut))}
          anchor={() => Array.from(document.querySelectorAll<HTMLElement>('[data-app]')).find((tile) => tile.dataset.app === open.key) ?? null}
          onClose={() => setOpenKey(null)}
        />
      )}
    </Column>
  );
}
