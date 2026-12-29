import type { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Mini, type MiniItem } from '../board/mini';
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
  /** Its apps, for the small picture. Null while Endstate still reads the file. */
  apps?: readonly MiniItem[] | null;
  /** What it holds and when it was saved. */
  detail?: ReactNode;
  /** Absent when the person cannot open it now, and `detail` says why. */
  onOpen?: () => void;
  /** It just came in, so it stands out. */
  isNew?: boolean;
  /** The one thing that is left to do with a save that cannot be opened. */
  action?: SaveAction;
}

export interface SetupPlace {
  id: string;
  icon: LucideIcon;
  title: string;
  /** Where it is, or what is missing. */
  note?: string;
  /** Opens the place itself, for example its folder. A screen reader hears the label. */
  openNote?: { label: string; onPress: () => void };
  saves: PlaceSave[];
  looking?: boolean;
  /** What stands there without a save. */
  empty?: string;
  /** `empty` says what went wrong. */
  failed?: boolean;
  /** Beside `empty`, when that says what went wrong. */
  retry?: { label: string; onPress: () => void; disabled?: boolean };
  action?: { label: string; onPress: () => void; disabled?: boolean };
  /** Why Endstate did not take the files that the person just gave it, a sentence for each. */
  refused?: readonly string[];
}

const PICTURE = { width: 124, height: 44 };

function Save({ save }: { save: PlaceSave }) {
  const { apps, action } = save;
  const text = (
    <>
      {(apps === null || !!apps?.length) && (
        <span className="hidden shrink-0 items-center justify-center lg:flex" style={PICTURE}>
          {apps && <Mini items={apps} {...PICTURE} largest={13} className="motion-safe:animate-fade-in" />}
        </span>
      )}
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block text-[15px] font-semibold [overflow-wrap:anywhere]">{save.name}</span>
        {save.isNew && <span className="block text-[13px] font-medium text-tone">Just opened</span>}
        {save.detail && <span className="block text-[13px] font-normal text-muted-foreground">{save.detail}</span>}
      </span>
    </>
  );
  return (
    <li data-testid={`profile-card-${save.testId ?? save.key}`} data-new={save.isNew || undefined} className={cn('flex items-center gap-1 rounded-2xl border border-border', save.onOpen && 'border-tone/40 bg-tone/[0.06]', save.isNew && 'border-tone')}>
      {save.onOpen ? (
        <Button variant="ghost" onClick={save.onOpen} className="h-auto min-h-[58px] min-w-0 flex-1 justify-between gap-4 whitespace-normal rounded-2xl px-4 py-1.5 text-left hover:bg-tone/15">
          {text}
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Button>
      ) : <div className="flex min-h-[58px] min-w-0 flex-1 items-center gap-4 px-4 py-2">{text}</div>}
      {action && <Button variant="ghost" size="sm" className={cn('mr-2 shrink-0 rounded-full', action.danger && 'text-status-danger hover:text-status-danger')} aria-label={`${action.label}: ${save.name}`} onClick={action.onPress}>{action.label}</Button>}
    </li>
  );
}

function Place({ place }: { place: SetupPlace }) {
  const { icon: Icon, retry } = place;
  return (
    <section aria-label={place.title} className="flex min-w-0 flex-col rounded-[20px] border border-border bg-card p-3.5">
      <div className="flex min-h-11 items-center gap-3">
        <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[hsl(217_32%_24%)] text-[hsl(217_80%_86%)]"><Icon className="h-[19px] w-[19px]" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1 leading-snug">
          <h2 className="break-words text-[15.5px] font-semibold">{place.title}</h2>
          {place.note && (place.openNote
            ? <Button variant="link" aria-label={place.openNote.label} onClick={place.openNote.onPress} className="h-auto max-w-full justify-start whitespace-normal p-0 text-left text-[13px] font-normal text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground">{place.note}</Button>
            : <p className="break-words text-[13px] text-muted-foreground">{place.note}</p>)}
        </div>
        {place.action && <Button variant="ghost" size="sm" className="shrink-0" onClick={place.action.onPress} disabled={place.action.disabled}>{place.action.label}</Button>}
      </div>
      {!!place.refused?.length && (
        <div role="alert" data-testid="setup-file-refused" className="mt-2 space-y-1 rounded-xl bg-warning/[0.16] px-3.5 py-2.5 text-[13.5px] leading-snug [overflow-wrap:anywhere]">
          {place.refused.map((text) => <p key={text}>{text}</p>)}
        </div>
      )}
      {place.saves.length > 0 ? (
        // The frame keeps its height with many saves, and its buttons scroll into sight with the focus.
        <ul className="mt-2 max-h-[232px] space-y-1.5 overflow-y-auto p-0.5 lg:max-h-[322px]">{place.saves.map((save) => <Save key={save.key} save={save} />)}</ul>
      ) : (place.looking || place.empty) && (
        <div className="flex min-h-[72px] items-center gap-3 px-2.5 text-[14px]">
          <p role={place.looking ? 'status' : place.failed ? 'alert' : undefined} className={cn('min-w-0 flex-1 break-words', place.failed ? 'text-status-danger' : 'text-muted-foreground')}>{place.looking ? 'Looking' : place.empty}</p>
          {retry && <Button variant="secondary" size="sm" className="shrink-0 rounded-full" onClick={retry.onPress} disabled={retry.disabled}>{retry.label}</Button>}
        </div>
      )}
    </section>
  );
}

/** Where a setup can come from. Only places that this version can read from are here. */
export function SetupPlaces({ places, children }: { places: SetupPlace[]; children?: ReactNode }) {
  return (
    <Column>
      <StepHeading step="places" sub="Endstate looks in these places by itself">Set up from what?</StepHeading>
      <div className={places.length > 1 ? 'mt-5 grid grid-cols-2 gap-3 lg:mt-8' : 'mx-auto mt-5 max-w-[520px] lg:mt-8'}>{places.map((place) => <Place key={place.id} place={place} />)}</div>
      {children}
    </Column>
  );
}
