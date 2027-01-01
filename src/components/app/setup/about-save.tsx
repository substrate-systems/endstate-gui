/** What a save is, beside its apps: when it was made, what it holds, and what a person can do with the file. */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Cloud, Monitor } from 'lucide-react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { day } from '@/lib/manage-model';
import { inventoryOf } from '@/lib/profile-packages';
import type { SaveContents } from '@/lib/save-contents';
import { NON_APP_SETTINGS_KINDS, SETTINGS_GROUP_COPY, countSettingsPhrase, settingsKind, type SettingsKind } from '@/lib/settings-kind';
import { oneLine, plainName } from '@/lib/setup-text';
import { packageCountPhrases, type SourceInventory } from '@/lib/source-inventory';
import { sourceName } from '@/lib/source-names';
import type { BackupListItem, ProfileInspectionData, ProfileInspectionSettingsApp } from '@/types';
import type { SaveAction } from './setup-places';
import { SideButton } from '../board/parts';
import { appCount } from './rows';

interface AboutSaveProps {
  name: string;
  /** Absent for a save that is only online. */
  path?: string;
  /** It has a password, so only the time of the file is known. Null when that is not known either. */
  lockedFrom?: string | null;
  /** What the list of the online saves says of it. */
  cloud?: { where: string; savedAt: string; holds?: string };
  /** Absent while the engine did not read the file, or cannot. */
  contents?: SaveContents;
  /** The packages in a plain setup file. Null for a save file, whose packages the engine names. */
  onReadPackages?: (path: string) => Promise<SourceInventory | null>;
  /** Its copy online, when there is one. */
  online?: BackupListItem;
  actions: readonly SaveAction[];
  open: boolean;
  onClose: () => void;
  /** The button in the row of the save. The card stands beside it and gives it the focus back. */
  anchor: () => HTMLElement | null;
}

/**
 * A settings row belongs to no app only when every module it carries is of a non-app tier. The engine reports such a row
 * as `unresolved`, which here is not a failed association: there is no app to associate.
 */
function kindOf(row: ProfileInspectionSettingsApp): SettingsKind {
  const kinds = new Set(row.moduleIds.map(settingsKind));
  if (kinds.size === 0 || kinds.has('app')) return 'app';
  const [kind] = kinds;
  return kinds.size === 1 ? kind : 'other';
}

function noteOf(row: ProfileInspectionSettingsApp): string | undefined {
  if (row.associationStatus === 'not_in_profile') return 'Its app is not in this save';
  return row.associationStatus === 'ambiguous' || row.associationStatus === 'unresolved' ? 'Endstate does not know which app it belongs to' : undefined;
}

/** "14 Dec, 20:15" */
const when = (iso: string): string => `${day(iso, new Date())}, ${new Intl.DateTimeFormat('en-GB', { timeStyle: 'short' }).format(new Date(iso))}`;

/** A group that opens in place. */
function Group({ title, rows }: { title: string; rows: Array<{ key: string; name: string; note?: string }> }) {
  if (rows.length === 0) return null;
  return (
    <details className="border-t border-border py-2.5 text-[14px]">
      <summary className="cursor-pointer rounded font-medium outline-none focus-visible:ring-2 focus-visible:ring-foreground">{title}, <span className="tabular-nums">{rows.length}</span></summary>
      <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto pl-4">
        {rows.map(({ key, name, note }) => <li key={key}>{name}{note && <span className="block text-[13px] text-muted-foreground">{note}</span>}</li>)}
      </ul>
    </details>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

/** For a person who looks into a problem. It shows only with the setting for it. */
function Technical({ data }: { data: ProfileInspectionData }) {
  return (
    <DetailsDisclosure title="Configuration details" className="border-t border-border pt-2.5">
      <dl className="max-h-52 space-y-2 overflow-y-auto text-[12px] text-muted-foreground">
        <div><dt>Manifest version</dt><dd className="font-mono">{data.profile.manifestVersion}</dd></div>
        {data.apps.map((app) => app.packageRefs.length > 0 && <div key={app.id}><dt className="text-foreground">{app.displayName}</dt><dd className="font-mono">{oneLine(app.packageRefs.join(', '))}</dd></div>)}
        {data.settingsApps.map((row) => (
          <div key={row.id}>
            <dt className="text-foreground">{row.displayName}</dt>
            <dd className="font-mono">{oneLine([...row.moduleIds, ...row.packageRefs].join(', '))}</dd>
            {row.candidateAppIds.length > 0 && <dd className="font-mono">Candidates: {oneLine(row.candidateAppIds.join(', '))}</dd>}
            <dd>{row.capturedEntryCount} captured {row.capturedEntryCount === 1 ? 'entry' : 'entries'}</dd>
          </div>
        ))}
        {data.warnings.map((warning) => <div key={warning.code}><dt className="text-foreground">{oneLine(warning.code)}</dt><dd>{oneLine(warning.message)}</dd></div>)}
      </dl>
    </DetailsDisclosure>
  );
}

/** The card of one save, from its row in the list. */
export function AboutSave({ name, path, lockedFrom, cloud, contents, onReadPackages, online, actions, open, onClose, anchor }: AboutSaveProps) {
  const [read, setRead] = useState<{ path: string; packages: SourceInventory | null } | null>(null);
  const ask = useRef(onReadPackages);
  ask.current = onReadPackages;
  useEffect(() => {
    if (!open || !ask.current || !path) return;
    let isHere = true;
    // A list of packages that cannot be read shows nothing.
    void ask.current(path).catch(() => null).then((packages) => { if (isHere) setRead({ path, packages }); });
    return () => { isHere = false; };
  }, [open, path]);

  const data = contents?.data;
  // What the app read in a plain setup file comes first.
  const inventory = (read && read.path === path && read.packages) || inventoryOf(data?.sourceInventory) || {};
  const settings = (data?.settingsApps ?? []).map((row) => ({ row, kind: kindOf(row) }));
  const ofKind = (kind: SettingsKind) => settings.filter((one) => one.kind === kind).map(({ row }) => ({ key: row.id, name: row.displayName, note: kind === 'app' ? noteOf(row) : undefined }));
  // The engine says whose the settings are. An app has one row, with its own name, also when the engine keeps its settings in parts or under another name.
  const apps = new Map((data?.apps ?? []).map(({ id, displayName }) => [id, displayName]));
  const ownerOf = (key: string) => { const { associationStatus, appId } = data!.settingsApps.find(({ id }) => id === key)!; return associationStatus === 'included' && appId !== null && apps.has(appId) ? appId : null; };
  const ofApps = [...new Map(ofKind('app').map((one) => { const owner = ownerOf(one.key); return [owner ?? one.key, owner === null ? one : { ...one, name: apps.get(owner)! }]; })).values()];
  const holds = data && [
    appCount(data.apps.length),
    data.summary.verifiedSettingsAppCount > 0 && `the settings of ${appCount(data.summary.verifiedSettingsAppCount)}`,
    ...NON_APP_SETTINGS_KINDS.map((kind) => { const count = ofKind(kind).length; return count > 0 && countSettingsPhrase(kind, count); }),
    ...packageCountPhrases(Object.fromEntries(Object.entries(inventory).map(([manager, names]) => [sourceName(manager), names.length]))),
  ].filter(Boolean).join(', ');
  const savedAt = cloud?.savedAt ?? contents?.savedAt;
  const Place = cloud ? Cloud : Monitor;

  return (
    <AnchoredDialog open={open} onClose={onClose} anchor={anchor} className="tone-setup grid w-[372px] gap-4 p-5 [overflow-wrap:anywhere]">
      <div className="flex items-center gap-3.5 pr-8">
        <span className="tone-save flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-[16px] bg-tone/25"><Place className="h-8 w-8" aria-hidden="true" /></span>
        <div className="min-w-0">
          <DialogTitle className="text-[19px] font-semibold leading-tight tracking-normal">{name}</DialogTitle>
          <DialogDescription className="text-[13.5px] text-muted-foreground">{lockedFrom !== undefined ? ['Locked', lockedFrom && `from ${when(lockedFrom)}`].filter(Boolean).join(', ') : savedAt ? `Saved ${when(savedAt)}` : data ? 'The file does not say when' : 'Not known when it was saved'}</DialogDescription>
        </div>
      </div>
      {actions.length > 0 && (
        <div className="flex flex-col gap-2">
          {actions.map(({ id, label, onPress }) => <SideButton key={id} className="h-[38px] w-full text-[14px] lg:h-[38px]" onClick={() => { onClose(); onPress(); }}>{label}</SideButton>)}
        </div>
      )}
      <dl className="grid grid-cols-[112px_1fr] gap-x-3 gap-y-2.5 text-[14px]">
        {lockedFrom === undefined && <Fact label="In it">{(cloud ? cloud.holds : holds) ?? 'Not known'}</Fact>}
        <Fact label="Where">{cloud?.where ?? oneLine(path ?? '')}</Fact>
        {online && <Fact label="Online">{[online.versionCount > 0 && `${online.versionCount} version${online.versionCount === 1 ? '' : 's'}`, `backed up ${day(online.updatedAt, new Date())}`].filter(Boolean).join(', ')}</Fact>}
      </dl>
      {data?.warnings.some(({ impact }) => impact === 'inventory_incomplete') && <p role="status" className="text-[14px] text-status-warning">Endstate could not read everything in this file, so something can be missing here</p>}
      {data && (
        <div>
          <Group title="Settings of apps" rows={ofApps} />
          {NON_APP_SETTINGS_KINDS.map((kind) => <Group key={kind} title={SETTINGS_GROUP_COPY[kind].heading} rows={ofKind(kind)} />)}
          {Object.entries(inventory).map(([manager, names]) => <Group key={manager} title={`${sourceName(manager)} packages`} rows={names.map((one, i) => ({ key: `${one} ${i}`, name: plainName(one) }))} />)}
          <Technical data={data} />
        </div>
      )}
    </AnchoredDialog>
  );
}
