/** What a save is, beside its apps: when it was made, what it holds, and what a person can do with the file. */

import { forwardRef, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { day } from '@/lib/manage-model';
import { inventoryOf } from '@/lib/profile-packages';
import type { SaveContents } from '@/lib/save-contents';
import { NON_APP_SETTINGS_KINDS, SETTINGS_GROUP_COPY, countSettingsPhrase, settingsKind, type SettingsKind } from '@/lib/settings-kind';
import { oneLine, plainName } from '@/lib/setup-text';
import { packageCountPhrases, type SourceInventory } from '@/lib/source-inventory';
import { sourceName } from '@/lib/source-names';
import type { BackupListItem, ProfileInspectionData, ProfileInspectionSettingsApp } from '@/types';
import type { SaveAction } from './setup-places';
import { appCount } from './rows';

interface AboutSaveProps {
  name: string;
  path: string;
  /** Absent while the engine did not read the file, or cannot. */
  contents?: SaveContents;
  /** The packages in a plain setup file. Null for a save file, whose packages the engine names. */
  onReadPackages?: (path: string) => Promise<SourceInventory | null>;
  /** Its copy online, when there is one. */
  online?: BackupListItem;
  actions: readonly SaveAction[];
  open: boolean;
  onClose: () => void;
  /** The button that the focus goes back to. */
  button?: RefObject<HTMLButtonElement>;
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

const when = (iso: string): string => new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso));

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

/** The way to it, below the buttons of the board. */
export const AboutButton = forwardRef<HTMLButtonElement, { disabled?: boolean; onClick: () => void }>((props, ref) => (
  <Button ref={ref} variant="ghost" size="sm" className="h-9 rounded-full px-4 text-[14px] text-foreground/75" aria-haspopup="dialog" {...props}>About this save</Button>
));
AboutButton.displayName = 'AboutButton';

/** It stands beside the board and not in it, so that it stays open when the look below it ends. */
export function AboutSave({ name, path, contents, onReadPackages, online, actions, open, onClose, button }: AboutSaveProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [read, setRead] = useState<{ path: string; packages: SourceInventory | null } | null>(null);
  const ask = useRef(onReadPackages);
  ask.current = onReadPackages;
  useEffect(() => {
    if (!open || !ask.current) return;
    let isHere = true;
    // A list of packages that cannot be read shows nothing.
    void ask.current(path).catch(() => null).then((packages) => { if (isHere) setRead({ path, packages }); });
    return () => { isHere = false; };
  }, [open, path]);

  const data = contents?.data;
  // What the app read in a plain setup file comes first.
  const inventory = (read?.path === path && read.packages) || inventoryOf(data?.sourceInventory) || {};
  const settings = (data?.settingsApps ?? []).map((row) => ({ row, kind: kindOf(row) }));
  const ofKind = (kind: SettingsKind) => settings.filter((one) => one.kind === kind).map(({ row }) => ({ key: row.id, name: row.displayName, note: kind === 'app' ? noteOf(row) : undefined }));
  const holds = data && [
    appCount(data.apps.length),
    data.summary.verifiedSettingsAppCount > 0 && `the settings of ${appCount(data.summary.verifiedSettingsAppCount)}`,
    ...NON_APP_SETTINGS_KINDS.map((kind) => { const count = ofKind(kind).length; return count > 0 && countSettingsPhrase(kind, count); }),
    ...packageCountPhrases(Object.fromEntries(Object.entries(inventory).map(([manager, names]) => [sourceName(manager), names.length]))),
  ].filter(Boolean).join(', ');

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        className="tone-setup max-h-[calc(100vh-48px)] max-w-[520px] overflow-y-auto [overflow-wrap:anywhere]"
        onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); button?.current?.focus(); }}
      >
        <DialogHeader>
          <DialogTitle ref={heading} tabIndex={-1} className="pr-8 outline-none">{name}</DialogTitle>
          <DialogDescription className="sr-only">About this save</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-2 text-[14px]">
          {data && <Fact label="Saved">{contents.savedAt ? when(contents.savedAt) : 'The file does not say when'}</Fact>}
          <Fact label="Holds">{holds ?? 'Not known'}</Fact>
          <Fact label="File">{oneLine(path)}</Fact>
          {online && <Fact label="Online">{[online.versionCount > 0 && `${online.versionCount} version${online.versionCount === 1 ? '' : 's'}`, `backed up ${day(online.updatedAt, new Date())}`].filter(Boolean).join(', ')}</Fact>}
        </dl>
        {data?.warnings.some(({ impact }) => impact === 'inventory_incomplete') && <p role="status" className="text-[14px] text-status-warning">Endstate could not read everything in this file, so something can be missing here</p>}
        {data && (
          <div>
            <Group title="Settings of apps" rows={ofKind('app')} />
            {NON_APP_SETTINGS_KINDS.map((kind) => <Group key={kind} title={SETTINGS_GROUP_COPY[kind].heading} rows={ofKind(kind)} />)}
            {Object.entries(inventory).map(([manager, names]) => <Group key={manager} title={`${sourceName(manager)} packages`} rows={names.map((one, i) => ({ key: `${one} ${i}`, name: plainName(one) }))} />)}
            <Technical data={data} />
          </div>
        )}
        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {actions.map(({ id, label, onPress, danger }) => (
              <Button key={id} variant="secondary" className={cn('rounded-full', danger && 'text-status-danger hover:text-status-danger')} onClick={() => { onClose(); onPress(); }}>{label}</Button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
