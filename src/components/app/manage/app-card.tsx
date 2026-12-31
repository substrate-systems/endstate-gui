import type { ReactNode } from 'react';
import { ArrowUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import type { AppRow, Known } from '@/lib/manage-known';
import { sourceName } from '@/lib/manage-names';
import { changeSentence, keepingSentence, MAY_NEED_RESTART, newVersionLine, placeOf, updateSentence } from '@/lib/manage-model';
import { cn } from '@/lib/utils';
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
    <AnchoredDialog open onClose={onClose} anchor={anchor} className="tone-manage w-[372px] p-5">
      <div className="flex items-center gap-4 pr-8">
        <AppIcon row={row} size={60} marks={false} />
        <div className="min-w-0">
          <DialogTitle className="line-clamp-4 break-words text-xl font-semibold leading-tight tracking-normal">{row.name}</DialogTitle>
          {sub && <p className="mt-1 break-words text-[13px] text-muted-foreground">{sub}</p>}
        </div>
      </div>
      <WhatItIs description={row.description} fromPackage={row.fromPackage} />
      {children}
    </AnchoredDialog>
  );
}

const BOX = 'mt-4 break-words rounded-[10px] bg-foreground/[0.07] px-3.5 py-3 text-sm leading-relaxed text-popover-foreground';

/** The new version of an app, and the way to it. Without `onUpdate` it only says which one is out. */
function NewVersion({ row, onUpdate }: Pick<AppCardProps, 'row' | 'onUpdate'>) {
  const versions = newVersionLine(row);
  const shape = 'mt-1.5 flex w-full items-center justify-start gap-3 whitespace-normal rounded-[10px] border px-3 py-2 text-left';
  const words = (title: string) => (
    <>
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-tone/[0.16]"><ArrowUp className="h-[18px] w-[18px]" /></span>
      <span className="min-w-0 break-words">
        <span className="block text-[14.5px] font-semibold leading-snug">{title}</span>
        {versions && <span className="block text-[13px] font-normal leading-snug text-muted-foreground">{versions}</span>}
      </span>
    </>
  );
  return (
    <div className="mt-4">
      <h3 className="text-[13.5px] font-medium text-foreground/80">New version</h3>
      {onUpdate
        ? <Button variant="ghost" onClick={onUpdate} className={cn(shape, 'h-auto border-tone/60 bg-tone/[0.2] hover:bg-tone/[0.32]')}>{words('Update it')}</Button>
        : <div className={cn(shape, 'border-border')}>{words(versions ? 'It is out' : 'A new version is out')}</div>}
    </div>
  );
}

/** What is known about one app, and the way to its new version. */
export function AppCard({ row, known, now, anchor, onClose, onUpdate }: AppCardProps) {
  const gone = row.change === 'gone';
  const version = row.version ?? (row.installed ? 'version not known' : undefined);
  const changed = changeSentence(row, known, now);
  const place = placeOf(row);
  const inSave = keepingSentence(row, known);
  const hasNew = row.update.kind === 'available';
  const about = hasNew ? (row.restart === 'maybe' ? MAY_NEED_RESTART : null) : gone && !row.restart ? null : updateSentence(row);
  const facts: Array<[string, string]> = [];
  if (inSave) facts.push(['Your save', inSave]);
  if (place) facts.push([gone ? 'Came from' : 'Found by', place]);
  if (row.saved?.source) facts.push(['A new setup', `Takes it from ${sourceName(row.saved.source)}`]);

  return (
    <CardFrame row={row} anchor={anchor} onClose={onClose} sub={[row.maker, version].filter(Boolean).join(', ')}>
      {about && <p data-testid="card-updates" className="mt-3.5 break-words text-[14px] leading-relaxed">{about}</p>}
      <DialogDescription className={changed ? BOX : 'sr-only'}>{changed ?? updateSentence(row)}</DialogDescription>
      {hasNew && <NewVersion row={row} onUpdate={onUpdate} />}
      {facts.length > 0 && (
        <dl className="mt-5 grid grid-cols-[114px_1fr] gap-x-3 gap-y-2.5 text-sm">
          {facts.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </CardFrame>
  );
}

/** An app during an update, or after it. The last look no longer holds, so only the update says anything. */
export function RunCard({ row, state, note, anchor, onClose }: CardFrameProps & { state?: RunState; note?: string }) {
  return (
    <CardFrame row={row} anchor={anchor} onClose={onClose} sub={row.maker}>
      <DialogDescription className={BOX}>
        {note || (state ? RUN_NOTE[state] : 'Not in this update')}
      </DialogDescription>
    </CardFrame>
  );
}
