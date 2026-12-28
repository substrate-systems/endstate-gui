import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Check, HardDrive } from 'lucide-react';
import { motionAllowed } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { Mini, type MiniItem } from '../board/mini';
import { useRoom } from '../board/room';

/** Where the box stood on the step before, so that it comes from there. */
let left: { rect: DOMRect; at: number } | null = null;

interface SaveBoxProps {
  /** With its ending, or the name of the online backup. */
  name: string;
  contents: string;
  items: readonly MiniItem[];
  /** How many of them are in it, while the others come. */
  packed?: number;
  /** All that the person wanted is in the file, and nothing else is. */
  whole?: boolean;
}

/** The file of a save with the apps in it. It is open while they go in, and closes at the end. */
export function SaveBox({ name, contents, items, packed, whole }: SaveBoxProps) {
  const { small } = useRoom();
  const open = packed !== undefined;
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const before = left;
    left = null;
    if (before && performance.now() - before.at < 200 && motionAllowed() && typeof element.animate === 'function') {
      const now = element.getBoundingClientRect();
      element.animate([{ transform: `translate(${before.rect.left - now.left}px, ${before.rect.top - now.top}px)` }, { transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
    return () => { if (open) left = { rect: element.getBoundingClientRect(), at: performance.now() }; };
  }, [open]);

  let end: ReactNode = null;
  if (whole) end = <span data-testid="save-whole" className="flex h-6 w-6 shrink-0 animate-tick items-center justify-center rounded-full bg-tone-solid text-white motion-reduce:animate-none"><Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /></span>;
  return (
    <div ref={box} className="relative z-10 mx-auto max-w-[508px] rounded-[20px] bg-background">
      <div className={cn('overflow-hidden rounded-[20px] border-2 bg-tone/[0.06]', open ? 'border-dashed border-tone/60' : 'animate-shut border-tone motion-reduce:animate-none')}>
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
            <Mini items={items} shown={packed} width={small ? 400 : 440} rows={small ? 5 : 6} largest={small ? 14 : 20} />
          </div>
        )}
      </div>
    </div>
  );
}
