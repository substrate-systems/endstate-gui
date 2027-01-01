import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Check, HardDrive, Lock } from 'lucide-react';
import { MS, play } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { tileOf } from '../board/lifted';
import { Mini, type MiniItem } from '../board/mini';
import { ARRIVES } from '../board/parts';
import { useRoom } from '../board/room';
import { WorkRing } from '../board/work-ring';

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
  /** `working`: it is shut, and the engine locks it. `done`: nobody opens it without the password. */
  lock?: 'working' | 'done';
  /** What a person has to know about the file, below its apps. */
  children?: ReactNode;
  /** Other things need the room below it. */
  low?: boolean;
}

const fromTheBoard = (key: string) => tileOf(key)?.getBoundingClientRect();

/** Takes the box from its place on the step before. `goesOn`: the next step has it too. */
export function useBoxOnItsWay(box: RefObject<HTMLDivElement | null>, goesOn: boolean) {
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
    return () => { if (goesOn) left = { rect: element.getBoundingClientRect(), at: performance.now() }; };
  }, [box, goesOn]);
}

/** The name of a file. A long one is cut before the end that says whether it is locked. */
export function BoxName({ name, ...props }: { name: string; 'data-testid'?: string }) {
  const end = /(?: \(locked\))?\.[a-z]+$/i.exec(name)?.[0] ?? '';
  return (
    <p {...props} title={name} className="flex min-w-0 max-w-full text-[15px] font-semibold">
      <span className="truncate">{name.slice(0, name.length - end.length)}</span>
      {end && <span className="shrink-0 whitespace-pre">{end}</span>}
    </p>
  );
}

const MARK = 'flex h-6 w-6 shrink-0 animate-tick items-center justify-center rounded-full bg-tone-solid text-white motion-reduce:animate-none';

/** The file of a save with the apps in it. It is open while they go in, and closes at the end. */
export function SaveBox({ name, contents, items, packed, whole, isStopped = false, low, lock, children }: SaveBoxProps) {
  const { small } = useRoom();
  const open = packed !== undefined || isStopped;
  const box = useRef<HTMLDivElement>(null);
  useBoxOnItsWay(box, open || lock === 'working');

  let end: ReactNode = null;
  if (lock === 'working') end = <WorkRing />;
  // The lock says only that the file is locked. What is missing in it stands in the title, and below the file.
  else if (lock === 'done') end = <span data-testid="save-locked" className={MARK}><Lock className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" /></span>;
  else if (whole) end = <span data-testid="save-whole" className={MARK}><Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /></span>;
  return (
    <div ref={box} className={cn('relative z-20 mx-auto max-w-[508px] rounded-[18px] bg-background max-lg:max-w-[480px]', open && ARRIVES)}>
      <div className={cn('rounded-[18px] border-2', isStopped ? 'bg-status-warning/[0.08]' : 'bg-tone/[0.06]', isStopped ? 'border-dashed border-status-warning' : open ? 'border-dashed border-tone/60' : cn('border-tone', lock !== 'done' && 'animate-shut motion-reduce:animate-none'))}>
        <div className="flex min-h-[44px] items-center gap-2.5 px-3.5 py-2">
          <HardDrive className="h-[18px] w-[18px] shrink-0 text-tone" aria-hidden="true" />
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 leading-tight">
            <BoxName name={name} data-testid="save-receipt-name" />
            <p className="break-words text-[13.5px] text-muted-foreground" data-testid="save-receipt-contents">{contents}</p>
          </div>
          {end}
        </div>
        {items.length > 0 && (
          <div className={cn('border-t border-tone/25 px-4 py-2.5 transition-opacity duration-300 motion-reduce:transition-none lg:py-3.5', lock === 'working' && 'opacity-[0.35]')}>
            <Mini items={items} inside={packed} from={fromTheBoard} width={small ? 400 : 440} rows={small ? 5 : 6} largest={small || low ? 14 : 20} />
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
