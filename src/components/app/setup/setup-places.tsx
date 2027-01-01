import type { ReactNode } from 'react';
import { ChevronRight, Lock, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FactButton, FactLine } from '../board/fact-line';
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
  /** It has a password, so nobody knows its apps before it is open. */
  isLocked?: boolean;
  /** Absent when the person cannot open it now, and `detail` says why. */
  onOpen?: () => void;
  /** Opens what the save is, and what a person can do with the file. It gets its own button, for the card to stand beside. */
  onAbout?: (button: HTMLElement) => void;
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
}

const PICTURE = { width: 124, height: 44 };

function Save({ save }: { save: PlaceSave }) {
  const { apps, action } = save;
  const text = (
    <>
      {(save.isLocked || apps === null || !!apps?.length) && (
        <span className="hidden shrink-0 items-center justify-center lg:flex" style={PICTURE}>
          {save.isLocked && <Lock className="h-[22px] w-[22px] text-foreground/75" aria-hidden="true" />}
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
    <li data-testid={`profile-card-${save.testId ?? save.key}`} data-new={save.isNew || undefined} className={cn('relative flex items-center gap-1 rounded-2xl border border-border', save.onOpen && 'border-tone/40 bg-tone/[0.06]', save.isNew && 'border-tone')}>
      {save.onOpen ? (
        // The whole row opens the save, with "About" above it.
        <Button variant="ghost" onClick={save.onOpen} className="static h-auto min-h-[58px] min-w-0 flex-1 justify-start gap-4 whitespace-normal rounded-2xl px-4 py-1.5 text-left after:absolute after:inset-0 after:rounded-2xl hover:bg-transparent hover:after:bg-tone/10">
          {text}
        </Button>
      ) : <div className="flex min-h-[58px] min-w-0 flex-1 items-center gap-4 px-4 py-2">{text}</div>}
      {save.onAbout && (
        <Button variant="ghost" size="sm" aria-haspopup="dialog" aria-label={`About ${save.name}`} onClick={(event) => save.onAbout!(event.currentTarget)} className={cn('relative z-10 shrink-0 rounded-full font-normal hover:bg-tone/15', !save.onOpen && 'mr-1.5')}>About</Button>
      )}
      {save.onOpen && <ChevronRight className="mr-4 h-4 w-4 shrink-0" aria-hidden="true" />}
      {action && <Button variant="ghost" size="sm" className={cn('mr-2 shrink-0 rounded-full', action.danger && 'text-status-danger hover:text-status-danger')} aria-label={`${action.label}: ${save.name}`} onClick={action.onPress}>{action.label}</Button>}
    </li>
  );
}

function Place({ place }: { place: SetupPlace }) {
  const { icon: Icon, retry } = place;
  return (
    <section aria-label={place.title} data-beside className="flex min-w-0 flex-col rounded-[18px] border border-foreground/[0.14] bg-panel p-3.5">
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

export interface SetupPlacesProps {
  places: SetupPlace[];
  /** Why Endstate did not take the files that the person just gave it, a sentence for each. */
  refused?: readonly string[];
  /** Why this Endstate cannot open a save with a password, and what helps. */
  tooOld?: { text: string; act?: { label: string; onPress: () => void } } | null;
  /** What to say of the files that were just added, a text for each. */
  added?: readonly string[];
  /** Opens another file, beside why the last one was not taken. */
  again?: { onPress: () => void; disabled?: boolean };
  children?: ReactNode;
}

/** Where a setup can come from. Only places that this version can read from are here. */
export function SetupPlaces({ places, refused = [], tooOld, added = [], again, children }: SetupPlacesProps) {
  return (
    <Column>
      <StepHeading
        step="places"
        sub={tooOld ? <span role="alert"><FactLine warns text={tooOld.text.replace(/\.$/, '')} act={tooOld.act} /></span> : refused.length + added.length === 0 ? 'Endstate looks in these places by itself' : <>
          {added.length > 0 && (
            <span role="status" data-testid="setup-file-added" className="block [overflow-wrap:anywhere]">
              {added.map((text) => <span key={text} className="block">{text.replace(/\.$/, '')}</span>)}
            </span>
          )}
          {refused.length > 0 && <span role="alert" data-testid="setup-file-refused" className="text-status-warning [overflow-wrap:anywhere]">
            {refused.map((text) => <span key={text} className={cn(refused.length > 1 && 'block')}>{text.replace(/\.$/, '')}</span>)}
          </span>}
          {refused.length > 0 && again && <>{' '}<FactButton onClick={again.onPress} disabled={again.disabled}>Open another file</FactButton></>}
        </>}
      >
        Set up from what?
      </StepHeading>
      <div className={places.length > 1 ? 'mt-5 grid grid-cols-2 gap-3 lg:mt-8' : 'mx-auto mt-5 max-w-[520px] lg:mt-8'}>{places.map((place) => <Place key={place.id} place={place} />)}</div>
      {children}
    </Column>
  );
}
