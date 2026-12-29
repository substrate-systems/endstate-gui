import { useRef, useState, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { LowButton } from '../board/parts';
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
  details?: { title: string; content: ReactNode; see?: string };
}

interface SeeThemProps {
  /** What the list is about, in the words beside the button. */
  about: string;
  title: string;
  /** What the button says, when nothing stands beside it. */
  label?: string;
  /** What a screen reader hears before `about`. The words of the button are a part of it. */
  spoken?: string;
  children: ReactNode;
}

/** A button that opens a list in a dialog, for what would take the room of the apps. */
export function SeeThem({ about, title, label, spoken = 'See them', children }: SeeThemProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const press = { ref: button, 'aria-haspopup': 'dialog' as const, 'aria-label': `${spoken}: ${about}`, onClick: () => setOpen(true) };
  return (
    <>
      {label ? <LowButton {...press}>{label}</LowButton> : <Button {...press} variant="ghost" size="sm" className="h-8 shrink-0 text-foreground/75">See them</Button>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="tone-setup max-h-[calc(100vh-48px)] max-w-[620px] overflow-y-auto [overflow-wrap:anywhere]"
          // Not on the first control: that one can change a choice, and a second press of Enter would do so.
          onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}
          onCloseAutoFocus={(event) => { event.preventDefault(); button.current?.focus(); }}
        >
          <DialogHeader>
            <DialogTitle ref={heading} tabIndex={-1} className="outline-none">{title}</DialogTitle>
            <DialogDescription>{about}</DialogDescription>
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** A line with more characters gets the width of the page, and shorter ones stand beside each other. */
const LONG = 62;
const withoutStop = (text: string | undefined) => text?.replace(/\.$/, '');

/** What a part says and nobody can change. */
function PartLine({ part }: { part: SetupPartInfo }) {
  const note = withoutStop(part.note);
  return (
    <div data-part={part.id} role={part.place && 'region'} aria-label={part.place} className={cn('flex min-h-11 items-center gap-3', Math.max(part.text.length, note?.length ?? 0) > LONG ? 'max-w-[720px] lg:max-w-[940px]' : 'max-w-[440px]')}>
      {part.isLock && <Lock className="h-[18px] w-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />}
      <span className="min-w-0 text-[14.5px] font-semibold leading-snug [overflow-wrap:anywhere]">
        {part.text}
        {note && <span className="block break-words text-[13px] font-normal text-muted-foreground">{note}</span>}
      </span>
      {part.details && <SeeThem about={part.text} title={part.details.title}>{part.details.content}</SeeThem>}
    </div>
  );
}

/** So much text in a box of the usual width would be higher than the row of the apps that it takes away. */
const WIDE = 130;

/** One choice in its box. What it is about stands behind a button below. */
function PartBox({ part, isAlone }: { part: SetupPartInfo; isAlone: boolean }) {
  const says = withoutStop([part.text !== part.label && part.text, part.note].filter(Boolean).join('. '));
  return (
    <div data-part={part.id} className={cn('min-w-0 flex-1 basis-[340px]', isAlone && (says ?? '').length > WIDE ? 'max-w-[720px]' : 'max-w-[508px]')}>
      <SwitchBox title={part.label} says={says} on={!!part.on} onChange={part.onChange!} busy={part.busy} className="mt-0 h-full max-w-none lg:mt-0" />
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
      <SeeThem about={text} title={details.title} label={isLow ? text : details.see} spoken={isLow ? undefined : details.see}>{details.content}</SeeThem>
    </span>
  );
});

export function SetupParts({ parts: all }: { parts: readonly SetupPartInfo[] }) {
  const boxes = all.filter(isBox);
  const lines = all.filter((part) => !part.isLow && !isBox(part));
  return (
    <>
      {boxes.length > 0 && <div className="mt-3 flex flex-wrap items-stretch justify-center gap-2.5 lg:mt-4">{boxes.map((part) => <PartBox key={part.id} part={part} isAlone={boxes.length === 1} />)}</div>}
      {lines.length > 0 && <div className="mt-2 flex flex-wrap items-center justify-center gap-x-8 gap-y-1.5 lg:mt-3">{lines.map((part) => <PartLine key={part.id} part={part} />)}</div>}
    </>
  );
}
