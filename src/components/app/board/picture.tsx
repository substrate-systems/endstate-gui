import { memo } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Face } from './face';
import type { BoardItem, Look } from './item';

const RING: Partial<Record<Look, string>> = {
  ask: 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--tone))]',
  look: 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--warning))]',
  bad: 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--warning))]',
  busy: 'scale-110 shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--tone))]',
};

const FAINT: Partial<Record<Look, string>> = {
  out: 'opacity-35 grayscale',
  wait: 'opacity-30 saturate-[.3]',
  ghost: 'scale-50 opacity-[.09]',
};

function Mark({ look, size }: { look: Look; size: number }) {
  if (look !== 'done' && look !== 'bad') return null;
  const mark = Math.max(14, Math.min(22, Math.round(size * 0.36)));
  const Icon = look === 'done' ? Check : X;
  return (
    <span
      className={cn('absolute flex items-center justify-center rounded-full ring-2 ring-background', look === 'done' ? 'bg-tone-solid text-white' : 'bg-warning text-black')}
      style={{ width: mark, height: mark, right: -mark * 0.25, bottom: -mark * 0.25 }}
    >
      <Icon style={{ width: mark * 0.68, height: mark * 0.68 }} strokeWidth={3.2} />
    </span>
  );
}

/** The icon with its state. The button around it says all of this in words, so it is hidden from a screen reader. */
export const Picture = memo(function Picture({ item, size, chosen = false, marks = true }: { item: Pick<BoardItem, 'name' | 'letters' | 'icon' | 'look'>; size: number; chosen?: boolean; marks?: boolean }) {
  return (
    <span aria-hidden="true" className="relative block shrink-0" style={{ width: size, height: size }}>
      <span
        className={cn(
          'block h-full w-full overflow-hidden rounded-[24%] transition duration-[450ms] ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none',
          FAINT[item.look],
          marks && RING[item.look],
          chosen && 'shadow-[0_0_0_3px_hsl(var(--background)),0_0_0_6px_hsl(var(--foreground))]',
        )}
      >
        <Face name={item.letters ?? item.name} icon={item.icon} size={size} />
      </span>
      {marks && <Mark look={item.look} size={size} />}
    </span>
  );
});
