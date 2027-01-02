import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { oneLine, quotedName } from '@/lib/setup-text';
import { cn } from '@/lib/utils';
import { Picture } from '../board/picture';
import { WhatItIs } from '../board/what-it-is';
import { CommandToCopy } from './command-to-copy';
import { boardItem, replacementText, TAKE_BACK, tickLabel, type SetupLine, type SetupRow } from './rows';
import { optionTitle, SetupOptions } from './setup-option';
import { WithCommands } from './with-commands';

/** Something of an app that the person can leave out while the app comes. */
export interface CardSwitch { label: string; /** The fact of the card that it says too. */ says?: string; on: boolean; onChange: (on: boolean) => void }

interface SetupCardProps {
  row: SetupRow;
  busy?: boolean;
  onTick?: (row: SetupRow, on: boolean) => void;
  onChoose?: (row: SetupRow, id: string) => void;
  onOpenLink?: (link: string) => void;
  /** Another look at the computer. */
  onCheckAgain?: () => void;
  /** Whether its settings and its extensions come, when the person can choose it here. */
  bring?: readonly CardSwitch[];
  anchor: () => HTMLElement | null;
  onClose: () => void;
}

/** One app beside its tile: what the setup does with it, where it comes from, and what the person can choose. */
export function SetupCard({ row, busy, onTick, onChoose, onOpenLink, onCheckAgain, bring = [], anchor, onClose }: SetupCardProps) {
  const item = boardItem(row);
  // The lists have the name of the package. A person asks where the app comes from.
  const sources = row.lines.filter(({ label }) => label === 'Source');
  const switches = row.ticked === false ? [] : bring;
  const facts: SetupLine[] = [
    ...(row.settings ? [{ label: 'Settings', text: row.settings }] : []),
    ...(sources.length > 0 ? sources : row.source ? [{ label: 'Source', text: row.source }] : []).map((line) => ({ ...line, label: 'Comes from' })),
    ...row.lines.filter(({ label }) => label !== 'Source' && label !== 'Package' && !switches.some(({ says }) => says === label)),
  ];
  const chosen = row.choice?.options.find(({ id }) => id === row.choice?.chosen);
  // The chosen option already shows its facts and note lower in this card.
  const lossReason = [chosen?.lose, chosen?.note].includes(oneLine(row.less?.reason)) ? undefined : row.less?.reason;
  return (
    <AnchoredDialog open onClose={onClose} anchor={anchor} className="tone-setup w-[372px] p-5">
      <div className="flex items-center gap-4 pr-8">
        <Picture item={item} size={60} marks={false} />
        <div className="min-w-0 break-words">
          <DialogTitle className="text-xl font-semibold leading-tight tracking-normal">{row.name}</DialogTitle>
          {row.maker && <p className="mt-1 text-[13px] text-muted-foreground">{row.maker}</p>}
        </div>
      </div>
      <DialogDescription className="sr-only">{item.spoken}</DialogDescription>
      <WhatItIs description={row.description} fromPackage={row.fromPackage} />
      {row.replacement && <p className="mt-3.5 text-[14px] [overflow-wrap:anywhere]">{replacementText(row)}</p>}
      {row.less && (
        <p className="mt-3.5 whitespace-pre-line text-[14px] [overflow-wrap:anywhere]">
          {row.less.text.charAt(0).toUpperCase() + row.less.text.slice(1)}{lossReason && <span className="block text-muted-foreground"><WithCommands text={lossReason} /></span>}
        </p>
      )}
      {row.what && <p className="mt-3.5 text-[14px] leading-snug text-muted-foreground">{row.what}</p>}
      {row.word && <p className="mt-3.5 break-words text-[14px]">{row.word}</p>}
      {row.note && <p className="mt-3.5 whitespace-pre-line break-words rounded-xl bg-foreground/[0.06] px-3.5 py-2.5 text-[14px] leading-snug"><WithCommands text={row.note} /></p>}
      {row.command && <CommandToCopy command={row.command} className="mt-2 px-3.5" />}
      {row.link && onOpenLink && <Button variant="secondary" className="mt-3 h-auto min-h-10 w-full whitespace-normal rounded-full [overflow-wrap:anywhere]" onClick={() => onOpenLink(row.link!)}>{`Open its page on ${new URL(row.link).host}`}</Button>}
      {(row.group === 'unchecked' || row.checksAgain) && onCheckAgain && <Button variant="secondary" className="mt-3 w-full rounded-full" aria-disabled={busy || undefined} onClick={onCheckAgain}>Check again</Button>}
      {row.choice && (
        <div className="mt-3.5">
          <p className="mb-2 text-[14px] font-semibold">{row.choice.title}</p>
          <SetupOptions name={row.name} choice={row.choice} busy={busy} onChoose={onChoose && ((id) => onChoose(row, id))} />
          {row.choice.canTakeBack && onChoose && <Button variant="secondary" className="mt-3 w-full rounded-full" onClick={() => onChoose(row, TAKE_BACK)}>Take this choice back</Button>}
        </div>
      )}
      {/* An app that comes with this one has only the choice that the person made for it. Taken back, it stands alone again. */}
      {row.also?.map((other) => other.choice && (
        <div key={other.key} className="mt-3.5 text-[14px]">
          <p className="break-words">{`For ${quotedName(other.name)} you chose ${optionTitle(other.choice.options.find(({ id }) => id === other.choice!.chosen) ?? { id: '', name: row.name })}`}</p>
          {onChoose && <Button variant="secondary" className="mt-2 w-full rounded-full" aria-label={`Take the choice for ${quotedName(other.name)} back`} onClick={() => onChoose(other, TAKE_BACK)}>Take this choice back</Button>}
        </div>
      ))}
      {row.ticked !== undefined && onTick && (
        <label className="mt-4 flex cursor-pointer items-center justify-between gap-4 border-t border-border pt-3 text-[15px] font-medium">
          {tickLabel(row, 'this app')}
          <Switch checked={row.ticked} aria-disabled={busy || undefined} onCheckedChange={(on) => onTick(row, on)} className="aria-disabled:opacity-50 data-[state=checked]:bg-tone-solid" />
        </label>
      )}
      {switches.map(({ label, on, onChange }) => (
        <label key={label} className="mt-3 flex cursor-pointer items-center justify-between gap-4 text-[15px] font-medium">
          {label}
          <Switch checked={on} aria-disabled={busy || undefined} onCheckedChange={(next) => { if (!busy) onChange(next); }} className="aria-disabled:opacity-50 data-[state=checked]:bg-tone-solid" />
        </label>
      ))}
      {facts.length > 0 && (
        <dl className="mt-3.5 grid grid-cols-[114px_1fr] gap-x-3 gap-y-3 border-t border-border pt-4 text-[14px]">
          {facts.map((fact) => (
            <div key={`${fact.label}-${fact.text}`} className="contents">
              <dt className="break-words text-muted-foreground">{fact.label}</dt>
              <dd className={cn('min-w-0 [overflow-wrap:anywhere]', fact.notable && 'text-status-warning')}>{fact.text}</dd>
            </div>
          ))}
        </dl>
      )}
    </AnchoredDialog>
  );
}
