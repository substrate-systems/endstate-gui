import { useRef, useState, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

export const BRING_SETTINGS_LABEL = 'Bring the settings';

/** A part of a setup that is no app: the settings, and what the setup writes itself. */
export interface SetupPartInfo {
  id: string;
  /** What it is and how much, for example "5 apps can bring their settings". */
  text: string;
  /** What it means for the person, for example what an undo brings back. */
  note?: string;
  /** The name of the switch. */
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
  details?: { title: string; content: ReactNode };
}

/** A button that opens a list in a dialog, for what would take the room of the apps. */
export function SeeThem({ about, title, label, children }: { /** What the list is about, in the words beside the button. */ about: string; title: string; /** What the button says, when nothing stands beside it. */ label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <Button ref={button} variant="ghost" size="sm" className={label ? 'h-9 rounded-full px-4 text-[14px] font-medium text-foreground/75 hover:text-foreground' : 'h-8 shrink-0 text-foreground/75'} aria-haspopup="dialog" aria-label={`See them: ${about}`} onClick={() => setOpen(true)}>{label ?? 'See them'}</Button>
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

function SetupPart({ part }: { part: SetupPartInfo }) {
  const note = part.note?.replace(/\.$/, '');
  return (
    <div data-part={part.id} role={part.place && 'region'} aria-label={part.place} className={cn('flex min-h-11 items-center gap-3', Math.max(part.text.length, note?.length ?? 0) > LONG ? 'max-w-[720px] lg:max-w-[940px]' : 'max-w-[440px]')}>
      {part.onChange && <Switch aria-label={part.label} checked={!!part.on} onCheckedChange={(on) => { if (!part.busy) part.onChange!(on); }} aria-disabled={part.busy || undefined} className="shrink-0 aria-disabled:opacity-50 data-[state=checked]:bg-tone-solid" />}
      {part.isLock && <Lock className="h-[18px] w-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />}
      <span className="min-w-0 text-[14.5px] font-semibold leading-snug [overflow-wrap:anywhere]">
        {part.text}
        {note && <span className="block break-words text-[13px] font-normal text-muted-foreground">{note}</span>}
      </span>
      {part.details && <SeeThem about={part.text} title={part.details.title}>{part.details.content}</SeeThem>}
    </div>
  );
}

/** The parts that are only a list to open. */
export const LowParts = ({ parts }: { parts: readonly SetupPartInfo[] }) => parts.filter(({ isLow }) => isLow).map(({ id, text, details }) => (
  <span key={id} data-part={id}><SeeThem about={text} title={details!.title} label={text}>{details!.content}</SeeThem></span>
));

export function SetupParts({ parts: all }: { parts: readonly SetupPartInfo[] }) {
  const parts = all.filter(({ isLow }) => !isLow);
  if (parts.length === 0) return null;
  return <div className="mt-2 flex flex-wrap items-center justify-center gap-x-8 gap-y-1.5 lg:mt-3">{parts.map((part) => <SetupPart key={part.id} part={part} />)}</div>;
}
