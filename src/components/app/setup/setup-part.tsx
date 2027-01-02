import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { isOfTheOldComputer } from '@/lib/engine-warnings';
import { withoutStop } from '@/lib/setup-text';
import { cn } from '@/lib/utils';
import type { CommandWarning } from '@/types';
import { LowButton } from '../board/parts';
import { useRoom } from '../board/room';
import { SwitchBox } from '../board/switch-box';

/** A part of a setup that is no app: the settings, and what the setup writes itself. */
export interface SetupPartInfo {
  id: string;
  /** What it is and how much, for example "The settings of 2 apps can’t come along". */
  text: string;
  /** What it means for the person, for example what an undo brings back. */
  note?: string;
  /** What the switch does. It is the title of its box. */
  label: string;
  /** Without these the person cannot turn it on, and `text` says why. */
  on?: boolean;
  onChange?: (on: boolean) => void;
  /** The engine looks again, so the switch waits. */
  busy?: boolean;
  /** Something that the system asks of the person. */
  isLock?: boolean;
  /** Its name as a place of the page, for a part that a person looks for. */
  place?: string;
  /** Only a list to open, so it stands with the small buttons below. */
  isLow?: boolean;
  /** `see`: the button for it, when the part has a box. It stands with the small buttons below then. */
  details?: { title: string; content: ReactNode; see?: string; /** The list has one thing, so the button does not say “them”. */ isOne?: boolean };
}

/**
 * A single note stands on the page itself. Several, or one that is about nothing a person made, wait behind a quiet button.
 * `more`: how many the app adds, which never stand on the page.
 */
export function noteButton(notes: readonly CommandWarning[], first: string, more = 0): Pick<SetupPartInfo, 'isLow' | 'text'> {
  if (notes.length === 1 && more === 0 && !isOfTheOldComputer(notes[0])) return { text: first };
  const count = notes.length + more;
  return { isLow: true, text: count === 1 ? '1 note about this setup' : `${count} notes about this setup` };
}

interface SeeThemProps {
  /** What the list is about, in the words beside the button. */
  about: string;
  title: string;
  /** What the button says, when nothing stands beside it. */
  label?: string;
  /** What a screen reader hears before `about`. The words of the button are a part of it. */
  spoken?: string;
  /** The list has one thing. */
  isOne?: boolean;
  children: ReactNode;
}

interface ListButtonProps extends Pick<SeeThemProps, 'about' | 'label' | 'spoken' | 'isOne'> {
  hold: Ref<HTMLButtonElement>;
  onOpen: () => void;
}

function ListButton({ about, label, isOne, spoken = isOne ? 'See it' : 'See them', hold, onOpen }: ListButtonProps) {
  const press = { ref: hold, 'aria-haspopup': 'dialog' as const, 'aria-label': `${spoken}: ${about}`, onClick: onOpen };
  return label ? <LowButton {...press}>{label}</LowButton> : <Button {...press} variant="ghost" size="sm" className="h-8 shrink-0 text-foreground/75">{isOne ? 'See it' : 'See them'}</Button>;
}

interface ListDialogProps extends Pick<SeeThemProps, 'about' | 'title' | 'children'> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button that has the focus after it. */
  button: () => HTMLButtonElement | null | undefined;
}

function ListDialog({ open, onOpenChange, button, about, title, children }: ListDialogProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="tone-setup max-h-[calc(100vh-48px)] max-w-[620px] overflow-y-auto [overflow-wrap:anywhere]"
        // Not on the first control: that one can change a choice, and a second press of Enter would do so.
        onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); button()?.focus(); }}
      >
        <DialogHeader>
          <DialogTitle ref={heading} tabIndex={-1} className="outline-none">{title}</DialogTitle>
          <DialogDescription>{about}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** A button that opens a list in a dialog, for what would take the room of the apps. */
export function SeeThem({ about, title, label, spoken, isOne, children }: SeeThemProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <ListButton about={about} label={label} spoken={spoken} isOne={isOne} hold={button} onOpen={() => setOpen(true)} />
      <ListDialog open={open} onOpenChange={setOpen} button={() => button.current} about={about} title={title}>{children}</ListDialog>
    </>
  );
}

const OpenList = createContext<{ open: (id: string) => void; hold: (id: string, button: HTMLButtonElement | null) => void } | null>(null);

/**
 * The lists of these parts. A choice in a list can turn a part from a line into a box, and its button then stands
 * elsewhere. So the open list belongs to the page, and stays open with the focus in it.
 */
export function PartLists({ parts, children }: { parts: readonly SetupPartInfo[]; children: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const now = parts.find(({ id, details }) => id === openId && !!details);
  /** What the dialog shows while it closes. */
  const last = useRef(now);
  useEffect(() => {
    if (now) last.current = now;
    else if (openId !== null) setOpenId(null);
  }, [now, openId]);
  const lists = useMemo(() => ({
    open: setOpenId,
    hold: (id: string, button: HTMLButtonElement | null) => { if (button) buttons.current.set(id, button); else buttons.current.delete(id); },
  }), []);
  const shown = now ?? last.current;
  return (
    <OpenList.Provider value={lists}>
      {children}
      {shown?.details && (
        <ListDialog open={!!now} onOpenChange={(open) => { if (!open) setOpenId(null); }} button={() => buttons.current.get(shown.id)} about={shown.text} title={shown.details.title}>
          {shown.details.content}
        </ListDialog>
      )}
    </OpenList.Provider>
  );
}

/** The button for the list of a part. `PartLists` around it has the list. */
function PartButton({ part, label, spoken }: { part: SetupPartInfo } & Pick<SeeThemProps, 'label' | 'spoken'>) {
  const lists = useContext(OpenList);
  return <ListButton about={part.text} label={label} spoken={spoken} isOne={part.details?.isOne} hold={(button) => lists?.hold(part.id, button)} onOpen={() => lists?.open(part.id)} />;
}

/** A line with more characters gets the width of the page, and shorter ones stand beside each other. */
const LONG = 62;

/** What a part says and nobody can change. */
function PartLine({ part }: { part: SetupPartInfo }) {
  const { close } = useRoom();
  const note = part.note && withoutStop(part.note);
  return (
    <div data-part={part.id} role={part.place && 'region'} aria-label={part.place} className={cn('flex items-center gap-3', close ? 'min-h-9' : 'min-h-11', Math.max(part.text.length, note?.length ?? 0) > LONG ? 'max-w-[720px] lg:max-w-[940px]' : 'max-w-[440px]')}>
      {part.isLock && <Lock className="h-[18px] w-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />}
      <span className="min-w-0 text-[14.5px] font-semibold leading-snug [overflow-wrap:anywhere]">
        {part.text}
        {note && <span className="block break-words text-[13px] font-normal text-muted-foreground">{note}</span>}
      </span>
      {part.details && <PartButton part={part} />}
    </div>
  );
}

/** So much text in a box of the usual width would take a second line, and a row of the apps with it. */
const WIDE = 64;

/** One choice in its box. What it is about stands behind a button below. */
function PartBox({ part, isAlone }: { part: SetupPartInfo; isAlone: boolean }) {
  const { close } = useRoom();
  const says = withoutStop([part.text !== part.label && part.text, part.note].filter(Boolean).join('. '));
  return (
    <div data-part={part.id} className={cn('min-w-0 flex-1 basis-[340px]', isAlone && says.length > WIDE ? 'max-w-[720px]' : 'max-w-[508px]')}>
      <SwitchBox title={part.label} says={says} on={!!part.on} onChange={part.onChange!} busy={part.busy} className={cn('mt-0 h-full max-w-none lg:mt-0', close && 'py-1.5')} />
    </div>
  );
}

const isBox = ({ onChange }: SetupPartInfo) => !!onChange;

/** The parts that are only a list to open, and the lists of the boxes. */
export const LowParts = ({ parts }: { parts: readonly SetupPartInfo[] }) => parts.map((part) => {
  const { id, text, details, isLow } = part;
  if (!details || !(isLow || isBox(part))) return null;
  return (
    <span key={id} data-list={id}>
      <PartButton part={part} label={isLow ? text : details.see} spoken={isLow ? undefined : details.see} />
    </span>
  );
});

/** What stands in lines, and what the system asks in one row, so that it does not take two from the apps. */
function PartLines({ lines }: { lines: readonly SetupPartInfo[] }) {
  const { close } = useRoom();
  const inOneRow = lines.length === 2 && lines.every(({ isLock }) => isLock);
  return lines.length === 0 ? null : (
    <div data-answer className={cn('mt-2 flex items-center justify-center gap-y-1.5', inOneRow ? 'gap-x-5 lg:gap-x-8 [&>*]:max-w-[460px]' : 'flex-wrap gap-x-8', close ? 'lg:mt-1.5' : 'lg:mt-3')}>{lines.map((part) => <PartLine key={part.id} part={part} />)}</div>
  );
}

const isAsked = (part: SetupPartInfo) => !!part.isLock && !part.isLow && !isBox(part);
/** So many apps in a small window push what stands below them out of sight. What the system asks then stands with the buttons. */
const useAsksAtButtons = () => { const { close, small } = useRoom(); return !!close && small; };

/** What the system asks of the person, when it stands with the buttons. */
export function AskedParts({ parts }: { parts: readonly SetupPartInfo[] }) {
  return useAsksAtButtons() ? <PartLines lines={parts.filter(isAsked)} /> : null;
}

export function SetupParts({ parts: all }: { parts: readonly SetupPartInfo[] }) {
  const { close } = useRoom();
  const atButtons = useAsksAtButtons();
  const boxes = all.filter(isBox);
  return (
    <>
      {boxes.length > 0 && <div data-answer className={cn('flex flex-wrap items-stretch justify-center gap-2.5', close ? 'mt-2 lg:mt-2.5' : 'mt-3 lg:mt-4')}>{boxes.map((part) => <PartBox key={part.id} part={part} isAlone={boxes.length === 1} />)}</div>}
      <PartLines lines={all.filter((part) => !part.isLow && !isBox(part) && !(atButtons && isAsked(part)))} />
    </>
  );
}
