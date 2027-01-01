import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Check, HardDrive } from 'lucide-react';
import { MS, play } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { tileOf } from '../board/lifted';
import { Mini, type MiniItem } from '../board/mini';
import { ARRIVES } from '../board/parts';
import { useRoom } from '../board/room';

/** Where the box stood on the step before, so that it comes from there. */
let left: { rect: DOMRect; at: number } | null = null;

interface SaveBoxProps {
  /** With its ending, or the name of the online backup. */
  name: string;
  contents: string;
  items: readonly MiniItem[];
  /** Those that are in it, by key, while the others come. */
  packed?: ReadonlySet<string>;
  /** It has the tick at the end. */
  whole?: boolean;
  /** Nothing was written, so it stays open. */
  isStopped?: boolean;
  /** Other things need the room below it. */
  low?: boolean;
}

const fromTheBoard = (key: string) => tileOf(key)?.getBoundingClientRect();

/** The file of a save with the apps in it. It is open while they go in, and closes at the end. */
export function SaveBox({ name, contents, items, packed, whole, isStopped = false, low }: SaveBoxProps) {
  const { small } = useRoom();
  const open = packed !== undefined || isStopped;
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const before = left;
    left = null;
    if (before && performance.now() - before.at < 200) {
      const now = element.getBoundingClientRect();
      const way = play(element, [{ transform: `translate(${before.rect.left - now.left}px, ${before.rect.top - now.top}px)` }, { transform: 'none' }], { ms: MS.travel });
      // On its way it passes over the rows and the buttons below, and takes no press that is for them.
      if (way) {
        element.style.pointerEvents = 'none';
        way.onfinish = way.oncancel = () => { element.style.pointerEvents = ''; };
      }
    }
    return () => { if (open) left = { rect: element.getBoundingClientRect(), at: performance.now() }; };
  }, [open]);

  let end: ReactNode = null;
  if (whole) end = <span data-testid="save-whole" className="flex h-6 w-6 shrink-0 animate-tick items-center justify-center rounded-full bg-tone-solid text-white motion-reduce:animate-none"><Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /></span>;
  return (
    <div ref={box} className={cn('relative z-20 mx-auto max-w-[508px] rounded-[18px] bg-background', open && ARRIVES)}>
      <div className={cn('rounded-[18px] border-2', isStopped ? 'bg-status-warning/[0.08]' : 'bg-tone/[0.06]', isStopped ? 'border-dashed border-status-warning' : open ? 'border-dashed border-tone/60' : 'animate-shut border-tone motion-reduce:animate-none')}>
        <div className="flex min-h-[44px] items-center gap-2.5 px-3.5 py-2">
          <HardDrive className="h-[18px] w-[18px] shrink-0 text-tone" aria-hidden="true" />
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 leading-tight">
            <p className="min-w-0 break-words text-[15px] font-semibold" data-testid="save-receipt-name">{name}</p>
            <p className="break-words text-[13.5px] text-muted-foreground" data-testid="save-receipt-contents">{contents}</p>
          </div>
          {end}
        </div>
        {items.length > 0 && (
          <div className="border-t border-tone/25 px-4 py-2.5 lg:py-3.5">
            <Mini items={items} inside={packed} from={fromTheBoard} width={small ? 400 : 440} rows={small ? 5 : 6} largest={small || low ? 14 : 20} />
          </div>
        )}
      </div>
    </div>
  );
}
