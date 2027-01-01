import { useId } from 'react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { KnownRow } from '@/lib/save-known';
import { settingsGlyph } from '@/lib/settings-glyph';
import { WITHOUT_APP } from '@/lib/settings-kind';
import { Picture } from '../board/picture';
import { WhatItIs } from '../board/what-it-is';

interface SaveCardProps {
  row: KnownRow;
  onToggle: (row: KnownRow) => void;
  onToggleSettings: (row: KnownRow) => void;
  onToggleKept: (row: KnownRow) => void;
  anchor: () => HTMLElement | null;
  onClose: () => void;
}

/** What stands below the words describes the switch, and is no part of its name. */
function Choice({ label, note, shared, on, isSome, onChange }: { label: string; note?: string; shared?: string | null; on: boolean; isSome?: boolean; onChange: () => void }) {
  const id = useId();
  const says = [note, shared].filter(Boolean);
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-border py-3">
      <span className="min-w-0 text-[15px] font-medium">
        <span id={`${id}-label`} className="block">{label}</span>
        {says.length > 0 && <span id={`${id}-says`}>{says.map((text) => <span key={text} className="block text-[13px] font-normal text-muted-foreground">{text}</span>)}</span>}
      </span>
      <Switch
        checked={on && !isSome} onCheckedChange={onChange} aria-labelledby={`${id}-label`} aria-describedby={says.length > 0 ? `${id}-says` : undefined}
        {...(isSome && { 'data-some': true })}
        className={cn('data-[state=checked]:bg-tone-solid', isSome && 'data-[state=unchecked]:bg-tone/50 [&>span]:data-[state=unchecked]:translate-x-2.5')}
      />
    </label>
  );
}

/** One app beside its tile: what the save holds of it, and what the person can leave out. */
export function SaveCard({ row, onToggle, onToggleSettings, onToggleKept, anchor, onClose }: SaveCardProps) {
  const isApp = row.kind === 'app';
  const inSave = row.state === 'in';
  /** Settings that no app on the list owns. Their switch says how much there is, and a fact stands only when something is not as usual. */
  const isAlone = row.kind === 'settings-only';
  const name = isAlone ? row.letters ?? row.name : row.name;
  const about = isAlone ? WITHOUT_APP : [row.maker, row.version].filter(Boolean).join(', ');
  const holds = row.settings === 'in' || row.settings === 'part';
  const switchable = isApp && inSave && row.settingsLeavable;

  const facts: Array<[string, string]> = [];
  if (isApp) {
    if (!switchable || (holds ? row.word !== 'Saved' : row.word.includes('another app'))) facts.push(['Settings', holds && row.word === 'Saved' && row.amount ? `Saved, ${row.amount}` : row.word]);
  } else {
    const word = row.state === 'out' ? row.word.replace(/^Left out(, |$)/, '') : holds && row.word === 'Saved' ? '' : row.word;
    if (word || !isAlone) facts.push(row.state === 'out' ? ['Left out', word || 'Yes'] : ['Saved', word || row.amount || 'Yes']);
  }
  if (row.extensions > 0) facts.push(['Extensions', `${row.extensions} in this save`]);
  const own = row.package !== row.name && row.package;
  if (isApp && (row.foundBy || own)) facts.push(['Found by', [row.foundBy, own].filter(Boolean).join(', ')]);

  const remarks = [...(inSave && holds && row.kept?.note ? [row.kept.note] : []), ...row.remarks];

  return (
    <AnchoredDialog open onClose={onClose} anchor={anchor} className="tone-save w-[372px] p-5">
      <div className="flex items-center gap-4 pr-8">
        <Picture item={{ name: row.name, letters: row.letters, icon: row.icon, glyph: settingsGlyph(isApp ? undefined : row.modules[0]), look: inSave ? 'plain' : 'out' }} size={60} marks={false} />
        <div className="min-w-0 break-words">
          <DialogTitle className="text-xl font-semibold leading-tight tracking-normal">{name}</DialogTitle>
          {about && <p className="mt-1 text-[13px] text-muted-foreground">{about}</p>}
        </div>
      </div>
      <DialogDescription className="sr-only">{inSave ? 'In this save' : row.state === 'out' ? 'Left out of this save' : 'Not in this save'}</DialogDescription>
      <WhatItIs description={row.description} fromPackage={row.fromPackage} />
      <div className="mt-4">
        {row.leavable && (
          <Choice label={isApp ? 'Save this app' : 'Save these settings'} note={(isAlone && row.amount) || undefined} on={inSave} onChange={() => onToggle(row)} />
        )}
        {switchable && (
          <Choice label="Save its settings" note={[row.isSome && 'Some of them', row.amount].filter(Boolean).join(', ') || undefined} shared={row.shared} on={row.settings !== 'out'} isSome={row.isSome} onChange={() => onToggleSettings(row)} />
        )}
        {inSave && holds && row.kept && (
          <Choice label="Keep a copy of files that a setup does not bring back" note={row.kept.on ? 'They stay in the save, only for you' : 'This save will not have them'} on={row.kept.on} onChange={() => onToggleKept(row)} />
        )}
      </div>
      {facts.length > 0 && <dl className="grid grid-cols-[112px_1fr] gap-x-3 gap-y-2 border-t border-border pt-3.5 text-sm">
        {facts.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="break-words text-muted-foreground">{name}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>}
      {remarks.length > 0 && (
        <ul aria-label="Notes" className="mt-3 space-y-1 border-t border-border pt-3 text-[13px] text-muted-foreground">
          {remarks.map((text, index) => <li key={index} className="break-words">{text}</li>)}
        </ul>
      )}
    </AnchoredDialog>
  );
}
