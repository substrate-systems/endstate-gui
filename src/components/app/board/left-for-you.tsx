/** What Endstate could not finish without the person, one row each. The same rows stand below the apps in each flow. */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { LowButton } from './parts';
import { useRoom } from './room';

export interface LeftThing {
  key: string;
  name: string;
  /** The icon, 36 wide. */
  picture: ReactNode;
  /** One sentence: what is the matter, or what the person does next. */
  says: ReactNode;
  /** Something failed, or the person must change something. What only waits is no warning. */
  warns?: boolean;
  /** Not a warning, and the person must still read it. */
  mustRead?: boolean;
  /** One button, a `WorkingButton`. It turns into the ring in its place while Endstate works on the row. */
  act?: ReactNode;
  /** Endstate works on it now. The row never leaves while it does. */
  isWorking?: boolean;
  /** The sentence is new, so a screen reader says it. */
  isNews?: boolean;
  /** Below the sentence, for example a command to copy. */
  below?: ReactNode;
}

/** So many rows stand on a page. The others are behind `MoreForYou`. */
export const ROWS_IN_SIGHT = 2;

interface RowsProps {
  things: readonly LeftThing[];
  className?: string;
  style?: CSSProperties;
}

/** The rows alone, for a place that has a frame of its own. */
export function LeftRows({ things, className, style }: RowsProps) {
  const list = useRef<HTMLUListElement>(null);
  // The row of the button that the person pressed goes when its work is done. The focus goes on to the one in its place.
  const pressed = useRef<number | null>(null);
  const isWorking = things.some((thing) => thing.isWorking);
  useLayoutEffect(() => {
    if (pressed.current === null || isWorking || document.activeElement !== document.body) return;
    const buttons = Array.from(list.current?.querySelectorAll<HTMLElement>(':scope > li button') ?? []);
    (buttons[Math.min(pressed.current, buttons.length - 1)] ?? document.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
    pressed.current = null;
  }, [things, isWorking]);
  if (things.length === 0) return null;
  return (
    <ul ref={list} className={className} style={style}>
      {things.map(({ key, name, picture, says, warns, mustRead, act, isWorking: works, isNews, below }, at) => (
        <li key={key} data-row={key} aria-busy={works || undefined} onClickCapture={() => { pressed.current = at; }} className="flex min-h-[54px] items-center gap-3.5 border-b border-border py-1.5">
          {picture}
          <span className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug">
            {name}
            <span role={works || isNews ? 'status' : undefined} className={cn('block text-[13px] font-normal', works ? 'text-muted-foreground' : warns ? 'text-status-warning' : mustRead ? 'text-foreground/85' : 'text-muted-foreground')}>{says}</span>
            {below}
          </span>
          {act}
        </li>
      ))}
    </ul>
  );
}

interface LeftForYouProps {
  title?: string;
  /** The title is for a screen reader alone: the rows say enough. */
  isBare?: boolean;
  /** Those in sight. `ROWS_IN_SIGHT` of them, unless the flow must show another number. */
  things: readonly LeftThing[];
  /** A row of its own kind, before all others. */
  lead?: ReactNode;
}

/** "Left for you", below the apps. */
export function LeftForYou({ title = 'Left for you', isBare = false, things, lead }: LeftForYouProps) {
  const { small, close } = useRoom();
  if (things.length === 0 && !lead) return null;
  return (
    <section data-answer aria-label={title} className={cn('mx-auto w-full', close ? 'max-w-[760px]' : 'max-w-[600px]', isBare ? 'mt-3' : 'mt-2')}>
      {/* In little room the rows say it themselves. */}
      {!small && !close && !isBare && <h2 className="mb-1 text-[14px] font-semibold text-muted-foreground">{title}</h2>}
      <div className="border-t border-border">
        {lead && <div className="border-b border-border py-1.5">{lead}</div>}
        <LeftRows things={things} />
      </div>
    </section>
  );
}

interface MoreForYouProps {
  /** The rows that are not in sight. */
  things: readonly LeftThing[];
  title?: string;
  /** The class with the colour of the flow, because the card stands outside of it. */
  tone: string;
}

/** The quiet button for the rows that have no room on the page. It opens them in a card, as an app does. */
export function MoreForYou({ things, title = 'Left for you', tone }: MoreForYouProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  if (things.length === 0) return null;
  return (
    <>
      <LowButton ref={button} aria-haspopup="dialog" onClick={() => setOpen(true)}>Show {things.length} more for you</LowButton>
      <AnchoredDialog open={isOpen} onClose={() => setOpen(false)} anchor={() => button.current} side="above" className={cn('w-[480px] px-5 pb-3 pt-4', tone)}>
        <DialogTitle className="mb-2 pr-8 text-[16px] font-semibold tracking-normal">{title}</DialogTitle>
        <DialogDescription className="sr-only">What Endstate could not finish without you</DialogDescription>
        <LeftRows things={things} className="border-t border-border [&>li:last-child]:border-b-0" />
      </AnchoredDialog>
    </>
  );
}
