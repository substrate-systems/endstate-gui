import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import type { AppRow, Known } from '@/lib/manage-known';
import { sourceName } from '@/lib/manage-names';
import { changeSentence, keepingSentence, placeOf, updateSentence } from '@/lib/manage-model';
import { WhatItIs } from '../board/what-it-is';
import { AppIcon, RUN_NOTE, type RunState } from './app-icon';

interface AppCardProps extends CardFrameProps {
  known: Known;
  now: Date;
  /** Updates this app, when that is possible now. */
  onUpdate?: () => void;
}

interface CardFrameProps {
  row: AppRow;
  anchor: () => HTMLElement | null;
  onClose: () => void;
}

function CardFrame({ row, anchor, onClose, sub, children }: CardFrameProps & { sub?: string; children: ReactNode }) {
  return (
    <AnchoredDialog open onClose={onClose} anchor={anchor} className="w-[372px] p-5">
      <div className="flex items-center gap-4 pr-8">
        <AppIcon row={row} size={60} marks={false} />
        <div className="min-w-0">
          <DialogTitle className="line-clamp-4 break-words text-xl font-semibold leading-tight tracking-normal">{row.name}</DialogTitle>
          {sub && <p className="mt-1 break-words text-sm text-muted-foreground">{sub}</p>}
        </div>
      </div>
      <WhatItIs description={row.description} fromPackage={row.fromPackage} />
      {children}
    </AnchoredDialog>
  );
}

/** What is known about one app, and the button to update it. */
export function AppCard({ row, known, now, anchor, onClose, onUpdate }: AppCardProps) {
  const gone = row.change === 'gone';
  const version = row.version ?? (row.installed ? 'version not known' : undefined);
  const changed = changeSentence(row, known, now);
  const place = placeOf(row);
  const facts: Array<[string, string]> = [];
  if (!gone || row.restart) facts.push(['Updates', updateSentence(row)]);
  const inSave = keepingSentence(row, known);
  if (inSave) facts.push(['Your save', inSave]);
  if (place) facts.push([gone ? 'Came from' : 'Comes from', place]);
  if (row.saved?.source) facts.push(['A new setup', `Takes it from ${sourceName(row.saved.source)}`]);

  return (
    <CardFrame row={row} anchor={anchor} onClose={onClose} sub={[row.maker, version].filter(Boolean).join(', ')}>
      <DialogDescription className={changed ? 'mt-4 break-words rounded-[10px] bg-foreground/[0.07] px-3.5 py-3 text-sm leading-relaxed text-popover-foreground' : 'sr-only'}>
        {changed ?? updateSentence(row)}
      </DialogDescription>
      <dl className="mt-4 grid grid-cols-[104px_1fr] gap-x-3 gap-y-2 text-sm">
        {facts.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {onUpdate && <Button className="mt-5 w-full bg-manage-solid text-white hover:bg-manage-solid/90" onClick={onUpdate}>Update this app</Button>}
    </CardFrame>
  );
}

/** An app while other apps, or this one, are updated. The last look no longer holds, so there is no version. */
export function RunCard({ row, state, note = 'Not in this update', anchor, onClose }: CardFrameProps & { state?: RunState; note?: string }) {
  return (
    <CardFrame row={row} anchor={anchor} onClose={onClose} sub={row.maker}>
      <DialogDescription className="mt-4 rounded-[10px] bg-foreground/[0.07] px-3.5 py-3 text-sm leading-relaxed text-popover-foreground">
        {state ? RUN_NOTE[state] : note}
      </DialogDescription>
    </CardFrame>
  );
}
