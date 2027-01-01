import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PARTS_TITLE, partsLast } from '@/lib/app-part';
import type { KnownRow, KnownSave } from '@/lib/save-known';
import { keptOf, put, putSettings, type LeftOut } from '@/lib/save-choices';
import type { SaveRowKind } from '@/lib/save-model';
import { NON_APP_SETTINGS_KINDS, SETTINGS_GROUP_COPY, WITHOUT_APP } from '@/lib/settings-kind';
import { settingsGlyph } from '@/lib/settings-glyph';
import { sourceName } from '@/lib/source-names';
import type { AppsSoFar } from '@/lib/apps-so-far';
import type { BoardGroup, BoardItem } from '../board/item';
import { FactLine } from '../board/fact-line';
import { KindChips, Legend, StepHeading, Tools, type Kind, type LegendEntry, type ToolsProps, type View } from '../board/parts';
import { Column, useRoom } from '../board/room';
import { AppIcons, AppList, isFew } from '../board/tray';
import { SaveBox } from './save-box';
import { SaveCard } from './save-card';
import { LeadLine, MoreNotes, withLead, type Line } from './save-lines';

/** What stands on the board while the engine looks. */
export interface Looking {
  title: string;
  /** Below the title. */
  sub?: ReactNode;
  soFar: AppsSoFar;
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
  /** The look ended just now, so its apps take their places together. */
  comes?: boolean;
  /** What the look could not say. */
  lines: readonly Line[];
  /** Below the counts: the name of the file and the button. */
  children?: ReactNode;
}

const GROUPS: Array<{ id?: string; kind: SaveRowKind; title: string; isParts?: boolean }> = [
  { kind: 'app', title: 'Apps' },
  { id: 'parts', kind: 'app', title: PARTS_TITLE, isParts: true },
  { kind: 'settings-only', title: WITHOUT_APP },
  ...NON_APP_SETTINGS_KINDS.map((kind) => ({ kind, title: SETTINGS_GROUP_COPY[kind].heading })),
];
const partOf = (row: KnownRow): boolean => row.kind === 'app' && !!row.part;
const inTray = (row: KnownRow) => row.kind === 'app' || row.kind === 'settings-only';
const kindOf = (row: KnownRow): Kind => (partOf(row) ? 'part' : inTray(row) ? 'app' : 'settings');
const CHIPS: readonly Kind[] = ['app', 'part', 'settings'];
/** What stands at a tile. That settings belong to no app on the list, their place and their card say. Where an app has the same name, the tile says it too. */
const nameOf = (row: KnownRow, taken?: ReadonlySet<string>): string => (row.kind === 'settings-only' && row.letters && !taken?.has(row.letters) ? row.letters : row.name);
/** So many names fit in the line below the heading. */
const MANY_FOUND = 3;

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

const NOTHING: Pick<KnownSave, 'rows' | 'packages' | 'notes' | 'logins' | 'missingWords' | 'contents'> & { counts: Partial<KnownSave['counts']> } = { rows: [], counts: {}, packages: {}, notes: [], logins: [], missingWords: '', contents: '' };
const more = (count: number | undefined): boolean => (count ?? 0) > 0;

/** What the file holds, in a few words. */
export const holdsOf = ({ contents, besides }: Pick<KnownSave, 'contents' | 'besides'>): string => [contents, ...besides].filter(Boolean).join(', ');

const foundSoFar = ({ found }: AppsSoFar): LegendEntry[] => (found === null ? [] : [{ id: 'found', count: found, label: 'found', mark: 'solid', fixed: true }]);

/** The search and the view. Where each app has its name in sight, nobody has to search. */
function BoardTools({ count, search, onSearch, ...props }: Omit<ToolsProps, 'onSearch'> & { count: number; onSearch: (value: string) => void }) {
  const { small } = useRoom();
  return <Tools {...props} search={search} onSearch={isFew(count, small) && !search ? undefined : onSearch} />;
}

/** Everything that the save holds, and what the person can leave out of it. The apps keep their place when the answer comes. */
export function SaveBoard({ known, looking, packing, comes = false, leftOut, onLeftOut, lines, children }: SaveBoardProps) {
  const { rows, counts, packages, notes, logins, missingWords, contents } = known ?? NOTHING;
  const [view, setView] = useState<View>('icons');
  const [search, setSearch] = useState('');
  const [chosen, setFilter] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('all');
  const [openKey, setOpenKey] = useState<string | null>(null);
  // A new look is a new save, and what a person looked for in the last one is over.
  const [wasLooking, setWasLooking] = useState(!!looking);
  if (wasLooking !== !!looking) {
    setWasLooking(!!looking);
    if (looking) {
      setView('icons');
      setSearch('');
      setKind('all');
      setFilter(null);
      setOpenKey(null);
    }
  }

  // A filter ends when nothing is left in it, for example after everything came back.
  const filter = chosen && rows.some((row) => passes(chosen, row)) ? chosen : null;
  const missing = rows.filter(lacks).length;
  const words = search.trim().toLowerCase();
  const kinds = CHIPS.filter((one) => rows.some((row) => kindOf(row) === one));
  const only = view === 'list' && kinds.includes(kind) ? kind : 'all';
  const found = useMemo(
    () => new Set(rows.filter((row) => (!filter || passes(filter, row)) && (only === 'all' || kindOf(row) === only) && (!words || row.name.toLowerCase().includes(words) || !!row.package?.toLowerCase().includes(words))).map((row) => row.key)),
    [rows, filter, words, only],
  );
  const narrowed = !!filter || !!words;

  const appNames = useMemo(() => new Set(rows.filter(({ kind }) => kind === 'app').map(({ name }) => name)), [rows]);
  const items = useMemo(() => new Map(rows.map((row): [string, BoardItem] => {
    const name = nameOf(row, appNames);
    return [row.key, {
      key: row.key, name, letters: row.letters, icon: row.icon, glyph: settingsGlyph(inTray(row) ? undefined : row.modules[0]), note: row.note, look: row.state === 'in' ? 'plain' : row.state === 'out' ? 'off' : 'out', spoken: [name, row.kind === 'settings-only' && name !== row.name && 'settings only', row.note.toLowerCase()].filter(Boolean).join(', '),
      tick: row.leavable ? { on: row.state === 'in', label: `Save ${row.name}` } : undefined,
    }];
  })), [rows, appNames]);
  const itemsOf = (some: KnownRow[]) => some.map((row) => items.get(row.key)!);

  const come = looking?.soFar.items ?? [];
  /** The names of the first look are not yet the apps of the save, so there is nothing to search. */
  const areApps = !!looking && come.length > 0 && (looking.soFar.from !== null || looking.soFar.found !== null);
  const named = areApps && words ? new Set(come.filter(({ name }) => name.toLowerCase().includes(words)).map(({ key }) => key)) : null;

  // The tray holds the apps. Settings of the system come in when somebody asks for them, or when there is nothing else.
  const apps = [...partsLast(rows.filter((row) => row.kind === 'app'), partOf), ...rows.filter((row) => row.kind === 'settings-only')];
  const asked = rows.filter((row) => !inTray(row) && narrowed && found.has(row.key));
  const onlyAsked = asked.length > 0 && !apps.some((row) => found.has(row.key));
  const tray = apps.length === 0 ? rows : onlyAsked ? asked : [...apps, ...asked];

  // Settings of the system are few. They stand in the frame of the apps, so that nothing below it moves.
  const trayBox = useRef<HTMLDivElement>(null);
  const [appsHeight, setAppsHeight] = useState(0);
  const isOfApps = view === 'icons' && !looking && !packing && !onlyAsked && !filter;
  useLayoutEffect(() => { if (isOfApps) setAppsHeight(trayBox.current?.querySelector<HTMLElement>('[role=group]')?.offsetHeight ?? 0); }, [isOfApps, rows.length]);

  const packs = packing ? itemsOf(apps.filter(isPacked)).map((item): BoardItem => (packing.packed.has(item.key) ? { ...item, look: 'ghost' } : item)) : [];

  const setAll = (some: KnownRow[], on: boolean) => onLeftOut(some.filter((row) => row.leavable).reduce((ids, row) => put(ids, row.key, on), leftOut));
  const turn = (key: string) => onLeftOut(put(leftOut, key, leftOut.has(key)));

  const groups: BoardGroup[] = GROUPS.flatMap(({ id, kind, title, isParts }) => {
    const all = rows.filter((row) => row.kind === kind && (kind !== 'app' || partOf(row) === !!isParts));
    const some = all.filter((row) => found.has(row.key));
    if (some.length === 0) return [];
    const inSave = all.filter((row) => row.state === 'in').length;
    const allOn = !all.some((row) => row.leavable && row.state === 'out');
    return [{
      id: id ?? kind,
      title: `${title}, ${narrowed ? some.length : `${inSave} of ${all.length}`}`,
      items: itemsOf(some),
      all: !narrowed && all.some((row) => row.leavable) ? { label: allOn ? 'Turn all off' : 'Turn all on', onPress: () => setAll(all, !allOn) } : undefined,
    }];
  });

  const legend: LegendEntry[] = [
    ...(more(counts.apps) ? [{ id: 'apps', count: counts.apps!, label: 'to save', mark: 'solid' as const }] : []),
    ...(rows.some(hasSettings) ? [{ id: 'settings', count: counts.withSettings!, label: 'with settings', mark: 'soft' as const }] : []),
    ...NON_APP_SETTINGS_KINDS.filter((kind) => more(counts[kind])).map((kind) => ({ id: kind, count: counts[kind]!, label: counts[kind] === 1 ? SETTINGS_GROUP_COPY[kind].singular : SETTINGS_GROUP_COPY[kind].plural, mark: 'soft' as const })),
    ...(more(counts.settingsOnly) ? [{ id: 'settings-only', count: counts.settingsOnly!, label: 'settings only', mark: 'soft' as const }] : []),
    ...Object.entries(packages).map(([manager, count]) => ({ id: `packages:${manager}`, count, label: `${sourceName(manager)} ${count === 1 ? 'package' : 'packages'}`, mark: 'soft' as const, fixed: true })),
    ...(missing > 0 ? [{ id: 'missing', count: missing, label: missingWords, mark: 'warn' as const }] : []),
    ...(more(counts.leftOut) ? [{ id: 'out', count: counts.leftOut!, label: 'turned off', mark: 'faded' as const }] : []),
  ];

  const filtered = rows.filter((row) => found.has(row.key));
  const withSettings = filtered.filter((row) => row.state === 'in' && row.settingsLeavable);
  const settingsOn = withSettings.some((row) => row.settings !== 'out');
  const canLeave = filtered.filter((row) => row.leavable && row.state === 'in');
  /** The line below the title is for what the person asked for, else for the most important thing about this look. */
  const { lead, behind } = withLead(lines);
  let isAboutLook = false;
  let sub: ReactNode = view === 'list' ? 'Click an app to open it. Its tick leaves it out or brings it back' : 'Click an app to see what is saved';
  if (looking) sub = looking.sub;
  else if (packing || rows.length === 0) sub = undefined;
  else if (words && (!filter || found.size === 0)) {
    const hits = rows.filter((row) => found.has(row.key));
    const names = hits.map((row) => nameOf(row, appNames));
    const ofApps = hits.every((row) => row.kind === 'app');
    sub = names.length === 0 ? `No app called “${search.trim()}” on this computer` : `${names.length}${!ofApps ? '' : names.length === 1 ? ' app' : ' apps'} found${names.length <= MANY_FOUND ? `: ${names.join(', ')}` : ''}`;
  }
  else if (filter) {
    const press = filter === 'settings'
      ? withSettings.length === 0 ? null
        : { label: settingsOn ? 'Leave all settings out' : 'Save all settings', run: () => onLeftOut(withSettings.reduce((ids, row) => putSettings(ids, row, !settingsOn), leftOut)) }
      : filter === 'out' ? { label: filtered.length === 1 ? 'Turn it back on' : 'Turn them back on', run: () => { setAll(filtered, true); setFilter(null); } }
        : filter !== 'missing' && filter !== 'windows' && canLeave.length > 0 ? { label: canLeave.length === 1 ? 'Leave it out' : `Leave these ${canLeave.length} out`, run: () => { setAll(filtered, false); setFilter(null); } } : null;
    const says = filter === 'out' ? `Turned off, so ${filtered.length === 1 ? 'it' : 'they'} won’t be saved`
      : filter === 'windows' ? 'What Windows remembers for you. Click one to see it'
        : filter === 'settings' ? settingsOn ? `${filtered.length === 1 ? 'This app brings its' : `These ${filtered.length} apps bring their`} settings along` : 'Their settings stay here' : sub;
    sub = press ? <FactLine text={says} act={{ label: press.label, onPress: press.run }} /> : says;
  }
  else if (lines.length > 0) {
    isAboutLook = true;
    sub = <LeadLine line={lead!} />;
  }

  const open = openKey === null ? undefined : rows.find((row) => row.key === openKey);
  return (
    <Column
      top={!packing}
      page={looking ? 'looking' : packing ? 'packing' : 'ready'}
      onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented && !open && filter) setFilter(null); }}
    >
      <StepHeading step={looking ? 'scan' : packing ? 'saving' : 'ready'} middle={!!packing} sub={sub}>{looking ? looking.title : packing ? packing.title : contents ? `Save ${contents}` : 'Nothing left to save'}</StepHeading>
      {/* It keeps its height, so that a second line in it moves nothing. */}
      {packing && <div className="flow-root h-[46px] lg:h-[52px]">{packing.says}</div>}
      {!packing && (looking ? areApps : rows.length > 0) && (
        <BoardTools count={looking ? come.length : (apps.length > 0 ? apps : rows).length} search={search} onSearch={setSearch} view={view} onView={setView}>
          {!looking && view === 'list' && kinds.length > 1 && <KindChips kind={only} onKind={setKind} has={kinds} />}
        </BoardTools>
      )}
      {/* The box of a look stands there before the first name, so that the page waits for something that a person sees. */}
      {(looking ? looking.soFar.slots : rows.length) > 0 && (
        <div ref={trayBox} data-tray className="mt-2.5 lg:mt-3">
          {looking && view === 'list' && areApps
            ? <AppList groups={[{ id: 'app', title: 'Apps', items: named ? come.filter(({ key }) => named.has(key)) : come }]} openKey={null} />
            : looking ? <AppIcons items={come} slots={looking.soFar.slots} share="board" shown={named} openKey={null} atOnce />
              : packing ? <AppIcons items={packs} slots={packs.length} dense share="packing" shown={null} openKey={null} />
                : view === 'icons' ? <AppIcons items={itemsOf(tray)} share="board" wide={onlyAsked || apps.length === 0} atLeast={onlyAsked ? appsHeight : undefined} shown={narrowed ? found : null} openKey={openKey} onOpen={setOpenKey} atOnce={comes} />
                  : <AppList groups={groups} openKey={openKey} onOpen={setOpenKey} onTick={turn} />}
        </div>
      )}
      {packing ? <div className="mt-3 lg:mt-4"><SaveBox name={packing.name} contents={known!.inBox} items={packs} packed={packing.packed} /></div> : <Legend entries={looking ? foundSoFar(looking.soFar) : legend} chosen={filter} onChoose={setFilter}>
        {!looking && <MoreNotes lines={isAboutLook ? behind : lines} notes={[...logins, ...notes]} />}
      </Legend>}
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
