import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { countsElsewhere, isElsewhere, packagesElsewhere, settingsComeAlong, type Elsewhere, type OtherSystem } from '@/lib/other-system';
import type { KnownRow, KnownSave } from '@/lib/save-known';
import { keptOf, put, putSettings, type LeftOut } from '@/lib/save-choices';
import type { SaveRowKind } from '@/lib/save-model';
import { NON_APP_SETTINGS_KINDS, SETTINGS_GROUP_COPY } from '@/lib/settings-kind';
import { sourceName } from '@/lib/source-names';
import type { BoardGroup, BoardItem } from '../board/item';
import { Legend, StepHeading, Tools, type LegendEntry, type View } from '../board/parts';
import { Column } from '../board/room';
import { AppIcons, AppList } from '../board/tray';
import { SaveCard } from './save-card';
import { MoreNotes, SaveLines, type Line } from './save-lines';

interface SaveBoardProps {
  known: KnownSave;
  leftOut: LeftOut;
  onLeftOut: (leftOut: LeftOut) => void;
  otherSystems: OtherSystem[];
  /** What the look could not say. */
  lines: readonly Line[];
  /** Below the counts: the name of the file and the button. */
  children?: ReactNode;
}

const GROUPS: Array<{ kind: SaveRowKind; title: string }> = [
  { kind: 'app', title: 'Apps' },
  { kind: 'settings-only', title: 'Settings on their own' },
  ...NON_APP_SETTINGS_KINDS.map((kind) => ({ kind, title: SETTINGS_GROUP_COPY[kind].heading })),
];
const inTray = (row: KnownRow) => row.kind === 'app' || row.kind === 'settings-only';

const ELSEWHERE: Array<[Elsewhere, string, string, LegendEntry['dot']]> = [
  ['installs', 'installs by itself', 'install by themselves', 'solid'],
  ['choose', 'needs a choice', 'need a choice', 'ring'],
  ['stays', 'stays behind', 'stay behind', 'faded'],
  ['unknown', 'not known', 'not known', 'faded'],
];

const bringsSettings = (row: KnownRow) => row.state === 'in' && (row.settings === 'in' || row.settings === 'part');
/** Settings that are not saved, or not all. */
const lacks = (row: KnownRow) => row.state === 'lost' || (row.state === 'in' && (row.settings === 'missing' || row.settings === 'part'));
const hasSettings = (row: KnownRow) => row.kind === 'app' && row.settings !== 'none' && row.settings !== 'missing';

/** What a filter lets through. `<system>:<group>` stands for another system. */
function passes(filter: string, row: KnownRow, otherSystems: OtherSystem[]): boolean {
  switch (filter) {
    case 'apps': return row.state === 'in' && row.kind === 'app';
    case 'settings': return row.state === 'in' && hasSettings(row);
    case 'missing': return lacks(row);
    case 'out': return row.state === 'out';
    default: {
      const [target, is] = filter.split(':');
      const system = is && otherSystems.find((candidate) => candidate.target === target);
      if (!system) return row.state === 'in' && row.kind === filter;
      return row.kind === 'app' && (is === 'along' ? bringsSettings(row) && settingsComeAlong(system, row.manifestId) === true : row.state === 'in' && isElsewhere(system, row.manifestId) === is);
    }
  }
}

/** Everything that the save holds, and what the person can leave out of it. */
export function SaveBoard({ known, leftOut, onLeftOut, otherSystems, lines, children }: SaveBoardProps) {
  const { rows, counts, packages, notes } = known;
  const [view, setView] = useState<View>('icons');
  const [search, setSearch] = useState('');
  const [chosen, setFilter] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);

  // A filter ends when nothing is left in it, for example after everything came back.
  const filter = chosen && rows.some((row) => passes(chosen, row, otherSystems)) ? chosen : null;
  const missing = rows.filter(lacks).length;
  const words = search.trim().toLowerCase();
  const found = useMemo(
    () => new Set(rows.filter((row) => (!filter || passes(filter, row, otherSystems)) && (!words || row.name.toLowerCase().includes(words) || !!row.package?.toLowerCase().includes(words))).map((row) => row.key)),
    [rows, filter, otherSystems, words],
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
  const apps = rows.filter(inTray);
  const asked = rows.filter((row) => !inTray(row) && narrowed && found.has(row.key));
  const onlyAsked = asked.length > 0 && !apps.some((row) => found.has(row.key));
  const tray = apps.length === 0 ? rows : onlyAsked ? asked : [...apps, ...asked];

  const setAll = (some: KnownRow[], on: boolean) => onLeftOut(some.filter((row) => row.leavable).reduce((ids, row) => put(ids, row.key, on), leftOut));
  const turn = (key: string) => onLeftOut(put(leftOut, key, leftOut.has(key)));

  const groups: BoardGroup[] = GROUPS.flatMap(({ kind, title }) => {
    const all = rows.filter((row) => row.kind === kind);
    const some = all.filter((row) => found.has(row.key));
    if (some.length === 0) return [];
    const inSave = all.filter((row) => row.state === 'in').length;
    const every = inSave === all.length;
    const allOn = !all.some((row) => row.leavable && row.state === 'out');
    return [{
      id: kind,
      title: narrowed ? `${title}, ${some.length}` : `${title}, ${every ? all.length : `${inSave} of ${all.length}`}`,
      items: itemsOf(some),
      all: !narrowed && all.some((row) => row.leavable) ? { label: allOn ? 'Turn all off' : 'Turn all on', onPress: () => setAll(all, !allOn) } : undefined,
    }];
  });

  const legend: LegendEntry[] = [
    ...(counts.apps > 0 ? [{ id: 'apps', count: counts.apps, label: 'to save', dot: 'solid' as const }] : []),
    ...(rows.some(hasSettings) ? [{ id: 'settings', count: counts.withSettings, label: 'with settings', dot: 'soft' as const }] : []),
    ...(counts.settingsOnly > 0 ? [{ id: 'settings-only', count: counts.settingsOnly, label: counts.settingsOnly === 1 ? 'group of settings' : 'groups of settings', dot: 'soft' as const }] : []),
    ...NON_APP_SETTINGS_KINDS.filter((kind) => counts[kind] > 0).map((kind) => ({ id: kind, count: counts[kind], label: counts[kind] === 1 ? SETTINGS_GROUP_COPY[kind].singular : SETTINGS_GROUP_COPY[kind].plural, dot: 'soft' as const })),
    ...Object.entries(packages).map(([manager, count]) => ({ id: `packages:${manager}`, count, label: `${sourceName(manager)} ${count === 1 ? 'package' : 'packages'}`, dot: 'soft' as const, fixed: true })),
    ...(missing > 0 ? [{ id: 'missing', count: missing, label: known.missingWords, dot: 'warn' as const }] : []),
    ...(counts.leftOut > 0 ? [{ id: 'out', count: counts.leftOut, label: 'left out', dot: 'faded' as const }] : []),
  ];

  const filtered = rows.filter((row) => found.has(row.key));
  const withSettings = filtered.filter((row) => row.state === 'in' && row.settingsLeavable);
  const settingsOn = withSettings.some((row) => row.settings !== 'out');
  const canLeave = filtered.filter((row) => row.leavable && row.state === 'in');
  let sub: ReactNode = view === 'list' ? 'Click an app to open it. Its tick leaves it out or brings it back.' : 'Click an app to see what is saved';
  if (rows.length === 0) sub = undefined;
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
      onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented && !open && filter) setFilter(null); }}
    >
      <StepHeading step="ready" sub={sub}>{known.contents ? `Save ${known.contents}` : 'Nothing left to save'}</StepHeading>
      {rows.length > 0 && (
        <>
          <Tools search={search} onSearch={setSearch} view={view} onView={setView} />
          <div data-tray className="mt-2.5 lg:mt-3">
            {view === 'icons'
              ? <AppIcons items={itemsOf(tray)} shown={narrowed ? found : null} openKey={openKey} onOpen={setOpenKey} />
              : <AppList groups={groups} openKey={openKey} onOpen={setOpenKey} onTick={turn} />}
          </div>
        </>
      )}
      <Legend entries={legend} chosen={filter} onChoose={setFilter}>
        <MoreNotes lines={lines} notes={notes} />
      </Legend>
      <SaveLines lines={lines} />
      {otherSystems.map((system) => {
        const there = countsElsewhere(rows.filter((row) => row.kind === 'app' && row.state === 'in').map((row) => row.manifestId), system);
        const packaged = packagesElsewhere(packages, system);
        const settings = rows.filter((row) => row.kind === 'app' && bringsSettings(row)).map((row) => settingsComeAlong(system, row.manifestId));
        const along = settings.filter((comes) => comes === true).length;
        const entries: LegendEntry[] = ELSEWHERE.filter(([is]) => there[is] > 0).map(([is, one, many, dot]) => ({ id: `${system.target}:${is}`, count: there[is], label: there[is] === 1 ? one : many, dot }));
        // Most settings stay in the file on another system, so the number is there also when it is 0.
        if (settings.length > 0 && !settings.includes(null)) {
          entries.push({ id: `${system.target}:along`, count: along, label: along === 1 ? 'brings its settings' : 'bring their settings', dot: 'soft', fixed: along === 0 });
        }
        entries.push(...ELSEWHERE.filter(([is]) => packaged[is] > 0).map(([is, one, many, dot]) => ({ id: `${system.target}:packages:${is}`, count: packaged[is], label: packaged[is] === 1 ? `package ${one}` : `packages ${many}`, dot, fixed: true })));
        return <Legend key={system.target} title={`On ${system.name}`} entries={entries} chosen={filter} onChoose={setFilter} />;
      })}
      {children}
      {open && (
        <SaveCard
          row={open}
          otherSystems={otherSystems}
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
