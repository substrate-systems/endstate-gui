import { useRef, useState, type ReactNode } from 'react';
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
  details?: { title: string; content: ReactNode };
}

/** A button that opens a list in a dialog, for what would take the room of the apps. */
export function SeeThem({ about, title, children }: { /** What the list is about, in the words beside the button. */ about: string; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <Button ref={button} variant="ghost" size="sm" className="h-8 shrink-0 text-foreground/75" aria-haspopup="dialog" aria-label={`See them: ${about}`} onClick={() => setOpen(true)}>See them</Button>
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

/** From so many characters on, a sentence of the engine gets the whole width of a small window, and a note more of a large one. */
const LONG = 100;

function SetupPart({ part }: { part: SetupPartInfo }) {
  return (
    <div data-part={part.id} className={cn('flex min-h-11 flex-1 items-center lg:min-w-[420px] gap-2 rounded-2xl border border-border px-4 py-1.5', (part.note?.length ?? 0) > LONG ? 'lg:max-w-[720px]' : 'lg:max-w-[560px]', part.onChange || part.text.length > LONG ? 'min-w-full' : 'min-w-[300px]', part.on && 'border-tone/60 bg-tone/10')}>
      <span className="min-w-0 flex-1 text-[14px] leading-snug [overflow-wrap:anywhere] [text-wrap:pretty]">
        {part.text}
        {part.note && <span className={cn('block break-words text-[13px]', part.on ? 'text-foreground/80' : 'text-muted-foreground')}>{part.note}</span>}
      </span>
      {part.details && <SeeThem about={part.text} title={part.details.title}>{part.details.content}</SeeThem>}
      {part.onChange && <Switch aria-label={part.label} checked={!!part.on} onCheckedChange={(on) => { if (!part.busy) part.onChange!(on); }} aria-disabled={part.busy || undefined} className="aria-disabled:opacity-50 data-[state=checked]:bg-tone-solid" />}
    </div>
  );
}

export function SetupParts({ parts }: { parts: readonly SetupPartInfo[] }) {
  if (parts.length === 0) return null;
  return <div className="mt-2 flex flex-wrap justify-center gap-2 lg:mt-3.5">{parts.map((part) => <SetupPart key={part.id} part={part} />)}</div>;
}
