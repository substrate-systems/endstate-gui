import { useRef, useState, type ReactNode } from 'react';
import { ChevronRight, MoreHorizontal, type LucideIcon } from 'lucide-react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { StepHeading } from '../board/parts';
import { Column } from '../board/room';

export interface SaveAction {
  id: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
}

export interface PlaceSave {
  /** Its own among all saves of the list: two folders can hold files of one name. */
  key: string;
  /** What a test finds the row by, when the key is not it. */
  testId?: string;
  name: string;
  /** What it holds and when it was saved. */
  detail?: ReactNode;
  /** Absent when the person cannot open it now, and `detail` says why. */
  onOpen?: () => void;
  /** It just came in, so it stands out. */
  isNew?: boolean;
  /** What else a person can do with it. */
  actions?: SaveAction[];
}

export interface SetupPlace {
  id: string;
  icon: LucideIcon;
  title: string;
  /** Where it is, or what is missing. */
  note?: string;
  saves: PlaceSave[];
  looking?: boolean;
  /** What stands there without a save. */
  empty?: string;
  /** `empty` says what went wrong. */
  failed?: boolean;
  action?: { label: string; onPress: () => void; disabled?: boolean };
}

function MoreAbout({ save }: { save: PlaceSave }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={button} variant="ghost" size="icon" aria-haspopup="dialog" aria-label={`More about ${save.name}`} data-testid={`save-more-${save.testId ?? save.key}`} onClick={() => setOpen(true)} className="h-9 w-9 shrink-0 rounded-full text-muted-foreground">
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </Button>
      <AnchoredDialog open={open} onClose={() => setOpen(false)} anchor={() => button.current} className="tone-setup w-[264px] p-3">
        <DialogTitle className="break-words px-2 pb-1.5 pr-8 text-[15px] font-semibold leading-snug tracking-normal">{save.name}</DialogTitle>
        <DialogDescription className="sr-only">What you can do with this save</DialogDescription>
        {save.actions!.map(({ id, label, onPress, danger }) => (
          <Button key={id} variant="ghost" onClick={() => { setOpen(false); onPress(); }} className={cn('h-10 w-full justify-start rounded-xl px-2 text-[14px]', danger && 'text-status-danger hover:text-status-danger')}>{label}</Button>
        ))}
      </AnchoredDialog>
    </>
  );
}

function Save({ save }: { save: PlaceSave }) {
  const text = (
    <span className="min-w-0 flex-1 leading-snug">
      <span className="block text-[15px] font-semibold [overflow-wrap:anywhere]">{save.name}</span>
      {save.isNew && <span className="block text-[13px] font-medium text-tone">Just opened</span>}
      {save.detail && <span className="block text-[13px] font-normal text-foreground/75">{save.detail}</span>}
    </span>
  );
  return (
    <li data-testid={`profile-card-${save.testId ?? save.key}`} data-new={save.isNew || undefined} className={cn('flex items-center gap-1 rounded-2xl border border-border', !!save.actions?.length && 'pr-1.5', save.onOpen && 'border-tone/40 bg-tone/[0.06]', save.isNew && 'border-tone')}>
      {save.onOpen ? (
        <Button variant="ghost" onClick={save.onOpen} className="h-auto min-w-0 flex-1 justify-between gap-3 whitespace-normal rounded-2xl px-4 py-2.5 text-left hover:bg-tone/15">
          {text}
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Button>
      ) : <div className="flex min-w-0 flex-1 px-4 py-2.5">{text}</div>}
      {!!save.actions?.length && <MoreAbout save={save} />}
    </li>
  );
}

function Place({ place }: { place: SetupPlace }) {
  const { icon: Icon } = place;
  return (
    <section aria-label={place.title} className="flex min-w-0 flex-col rounded-[20px] border border-border bg-card p-3.5">
      <div className="flex min-h-11 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-tone/15 text-tone"><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1 leading-snug">
          <h2 className="break-words text-[15.5px] font-semibold">{place.title}</h2>
          {place.note && <p className="break-words text-[13px] text-muted-foreground">{place.note}</p>}
        </div>
        {place.action && <Button variant="ghost" size="sm" className="shrink-0" onClick={place.action.onPress} disabled={place.action.disabled}>{place.action.label}</Button>}
      </div>
      {place.saves.length > 0 ? (
        // The frame keeps its height with many saves, and its buttons scroll into sight with the focus.
        <ul className="mt-2.5 max-h-[232px] space-y-1.5 overflow-y-auto p-0.5">{place.saves.map((save) => <Save key={save.key} save={save} />)}</ul>
      ) : (place.looking || place.empty) && (
        <p role={place.looking ? 'status' : place.failed ? 'alert' : undefined} className={cn('break-words px-1.5 pb-2 pt-4 text-[14px]', place.failed ? 'text-status-danger' : 'text-muted-foreground')}>{place.looking ? 'Looking' : place.empty}</p>
      )}
    </section>
  );
}

/** Where a setup can come from. Only places that this version can read from are here. */
export function SetupPlaces({ places, children }: { places: SetupPlace[]; children?: ReactNode }) {
  return (
    <Column>
      <StepHeading step="places" sub="Endstate looks in these places by itself">Set up from what?</StepHeading>
      <div className={places.length > 1 ? 'mt-5 grid grid-cols-2 items-start gap-3 lg:mt-8' : 'mx-auto mt-5 max-w-[520px] lg:mt-8'}>{places.map((place) => <Place key={place.id} place={place} />)}</div>
      {children}
    </Column>
  );
}
