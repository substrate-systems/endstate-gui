import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { ARRIVES } from './parts';
import { WorkRing } from './work-ring';

interface WorkCardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** The icon of the app at work, 44 wide. Absent when the work is about no app. */
  picture?: ReactNode;
  name?: ReactNode;
  /** What happens to it now. */
  says: ReactNode;
  /** Another value of it brings the words in anew. */
  turn?: string;
  /** What a screen reader hears when it changes: all the words, or the name alone, because a time runs below it. */
  reads?: 'all' | 'name';
}

/** The app at work now, with the ring that turns. */
export function WorkCard({ picture, name, says, turn, reads = 'all', className, ...props }: WorkCardProps) {
  return (
    <div role={reads === 'all' ? 'status' : undefined} {...props} className={cn('mx-auto mt-2.5 flex min-h-[56px] w-full max-w-[420px] items-center gap-3.5 rounded-2xl border border-foreground/[0.14] bg-panel py-1.5 pl-2 pr-3.5 text-left lg:mt-[18px] lg:min-h-[66px] lg:py-2.5 lg:pl-3 lg:pr-[18px]', !picture && 'pl-3.5 lg:pl-[18px]', ARRIVES, className)}>
      {picture && <span className="relative z-20 h-11 w-11 shrink-0">{picture}</span>}
      <span key={turn} className={cn('min-w-0 flex-1 break-words leading-snug', ARRIVES)}>
        {name && <span aria-live={reads === 'name' ? 'polite' : undefined} className="block text-[16px] font-semibold">{name}</span>}
        <span className="block text-[13.5px] text-muted-foreground">{says}</span>
      </span>
      <WorkRing />
    </div>
  );
}
