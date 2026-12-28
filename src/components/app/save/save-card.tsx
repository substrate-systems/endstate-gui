import { useId } from 'react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { elsewhereFact, type OtherSystem } from '@/lib/other-system';
import type { KnownRow } from '@/lib/save-known';
import { Picture } from '../board/picture';

interface SaveCardProps {
  row: KnownRow;
  otherSystems: OtherSystem[];
  onToggle: (row: KnownRow) => void;
  onToggleSettings: (row: KnownRow) => void;
  onToggleKept: (row: KnownRow) => void;
  anchor: () => HTMLElement | null;
  onClose: () => void;
}

/** A long note stands beside the switch and not in its name, and a click on it changes nothing. */
function KeptChoice({ note, on, onChange }: { note: string; on: boolean; onChange: () => void }) {
  const id = useId();
  return (
    <div className="border-t border-border py-3">
      <label className="flex cursor-pointer items-center justify-between gap-4">
        <span className="min-w-0 text-[15px] font-medium">Keep a copy of files that a setup does not bring back</span>
        <Switch checked={on} onCheckedChange={onChange} aria-describedby={id} className="data-[state=checked]:bg-tone-solid" />
      </label>
      <p id={id} className="mt-1 break-words text-[13px] text-muted-foreground">{note}</p>
    </div>
  );
}

function Choice({ label, note, shared, on, isSome, onChange }: { label: string; note?: string; shared?: string | null; on: boolean; isSome?: boolean; onChange: () => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-border py-3">
      <span className="min-w-0 text-[15px] font-medium">
        {label}
        {note && <span className="block text-[13px] font-normal text-muted-foreground">{note}</span>}
        {shared && <span className="block text-[13px] font-normal text-muted-foreground">{shared}</span>}
      </span>
      <Switch
        checked={on && !isSome} onCheckedChange={onChange}
        {...(isSome && { 'aria-label': [label, note, shared].filter(Boolean).join(', '), 'data-some': true })}
        className={cn('data-[state=checked]:bg-tone-solid', isSome && 'data-[state=unchecked]:bg-tone/50 [&>span]:data-[state=unchecked]:translate-x-2.5')}
      />
    </label>
  );
}

/** One app beside its tile: what the save holds of it, and what the person can leave out. */
export function SaveCard({ row, otherSystems, onToggle, onToggleSettings, onToggleKept, anchor, onClose }: SaveCardProps) {
  const isApp = row.kind === 'app';
  const inSave = row.state === 'in';
  const about = [row.maker, row.version].filter(Boolean).join(', ');
  const holds = row.settings === 'in' || row.settings === 'part';
  const switchable = isApp && inSave && row.settingsLeavable;

  const facts: Array<[string, string]> = [];
  if (isApp) {
    if (!switchable || (holds ? row.word !== 'Saved' : row.word.includes('another app'))) facts.push(['Settings', holds && row.word === 'Saved' && row.amount ? `Saved, ${row.amount}` : row.word]);
  } else facts.push(row.state === 'out' ? ['Left out', row.word.replace(/^Left out(, |$)/, '') || 'Yes'] : ['Saved', holds && row.word === 'Saved' ? row.amount || 'Yes' : row.word]);
  if (isApp && row.foundBy) facts.push(['Found by', row.foundBy]);
  if (row.package && row.package !== row.name) facts.push(['Package', row.package]);
  if (row.kind === 'settings-only') facts.push(['Used by', 'Not known. Endstate names no app of this list.']);
  for (const system of otherSystems) {
    if (!isApp) continue;
    const there = elsewhereFact(system, row.manifestId);
    facts.push([`On ${system.name}`, there.app]);
    if (holds && there.settings) facts.push(['Its settings there', there.settings]);
  }

  return (
    <AnchoredDialog open onClose={onClose} anchor={anchor} className="tone-save w-[372px] p-5">
      <div className="flex items-center gap-4 pr-8">
        <Picture item={{ name: row.name, letters: row.letters, icon: row.icon, look: inSave ? 'plain' : 'out' }} size={60} marks={false} />
        <div className="min-w-0 break-words">
          <DialogTitle className="text-xl font-semibold leading-tight tracking-normal">{row.name}</DialogTitle>
          {about && <p className="mt-1 text-[13px] text-muted-foreground">{about}</p>}
        </div>
      </div>
      <DialogDescription className="sr-only">{inSave ? 'In this save' : row.state === 'out' ? 'Left out of this save' : 'Not in this save'}</DialogDescription>
      <div className="mt-4">
        {row.leavable && (
          <Choice label={isApp ? 'Save this app' : 'Save these settings'} on={inSave} onChange={() => onToggle(row)} />
        )}
        {switchable && (
          <Choice label="Save its settings" note={[row.isSome && 'Some of them', row.amount].filter(Boolean).join(', ') || undefined} shared={row.shared} on={row.settings !== 'out'} isSome={row.isSome} onChange={() => onToggleSettings(row)} />
        )}
        {inSave && holds && row.kept && (
          <KeptChoice note={row.kept.note} on={row.kept.on} onChange={() => onToggleKept(row)} />
        )}
      </div>
      <dl className="grid grid-cols-[112px_1fr] gap-x-3 gap-y-2 border-t border-border pt-3.5 text-sm">
        {facts.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="break-words text-muted-foreground">{name}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {row.remarks.length > 0 && (
        <ul aria-label="Notes" className="mt-3 space-y-1 border-t border-border pt-3 text-[13px] text-muted-foreground">
          {row.remarks.map((text, index) => <li key={index} className="break-words">{text}</li>)}
        </ul>
      )}
    </AnchoredDialog>
  );
}
