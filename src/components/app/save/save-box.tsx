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
  /** All that the person wanted is in the file, and nothing else is. */
  whole?: boolean;
  /** Nothing was written, so it stays open. */
  isOpen?: boolean;
  /** Other things need the room below it. */
  low?: boolean;
  /** What is not in it, in one line. */
  foot?: ReactNode;
}

const fromTheBoard = (key: string) => tileOf(key)?.getBoundingClientRect();

/** The file of a save with the apps in it. It is open while they go in, and closes at the end. */
export function SaveBox({ name, contents, items, packed, whole, isOpen, low, foot }: SaveBoxProps) {
  const { small } = useRoom();
  const open = packed !== undefined || !!isOpen;
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const before = left;
    left = null;
    if (before && performance.now() - before.at < 200) {
      const now = element.getBoundingClientRect();
      play(element, [{ transform: `translate(${before.rect.left - now.left}px, ${before.rect.top - now.top}px)` }, { transform: 'none' }], { ms: MS.travel });
    }
    return () => { if (open) left = { rect: element.getBoundingClientRect(), at: performance.now() }; };
  }, [open]);

  let end: ReactNode = null;
  if (whole) end = <span data-testid="save-whole" className="flex h-6 w-6 shrink-0 animate-tick items-center justify-center rounded-full bg-tone-solid text-white motion-reduce:animate-none"><Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /></span>;
  return (
    <div ref={box} className={cn('relative z-20 mx-auto max-w-[508px] rounded-[20px] bg-background', open && ARRIVES)}>
      <div className={cn('rounded-[20px] border-2 bg-tone/[0.06]', open ? 'border-dashed border-tone/60' : 'animate-shut border-tone motion-reduce:animate-none')}>
        <div className="flex items-center gap-3 px-4 py-2.5">
          <HardDrive className="h-[18px] w-[18px] shrink-0 text-tone" aria-hidden="true" />
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 leading-tight">
            <p className="min-w-0 break-words font-semibold" data-testid="save-receipt-name">{name}</p>
            <p className="break-words text-[13px] text-muted-foreground" data-testid="save-receipt-contents">{contents}</p>
          </div>
          {end}
        </div>
        {items.length > 0 && (
          <div className="border-t border-tone/25 px-4 py-3 lg:py-4">
            <Mini items={items} inside={packed} from={fromTheBoard} width={small ? 400 : 440} rows={small ? 5 : 6} largest={small || low ? 14 : 20} />
          </div>
        )}
        {foot && <p className="mx-4 mb-3 rounded-lg bg-foreground/[0.07] px-3 py-2 text-[13px] leading-snug text-muted-foreground">{foot}</p>}
      </div>
    </div>
  );
}
