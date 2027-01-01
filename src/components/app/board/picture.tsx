import { memo } from 'react';
import { Check, Minus, RotateCw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Face } from './face';
import type { BoardItem, Look } from './item';

/** The app at work has a ring too. The board has one of it, which goes from app to app, see `tile-motion.tsx`. */
const RING: Partial<Record<Look, string>> = {
  ask: 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--tone))]',
  look: 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--warning))]',
  bad: 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--warning))]',
};
export const CHOSEN = 'shadow-[0_0_0_3px_hsl(var(--background)),0_0_0_6px_hsl(var(--foreground))]';

const LOOKS: Partial<Record<Look, string>> = {
  out: 'opacity-35 grayscale',
  off: 'opacity-35 grayscale',
  wait: 'opacity-30 saturate-[.3]',
  busy: 'scale-110',
  // It goes at once, because it is on its way to another place already.
  ghost: 'scale-50 opacity-[.09] !duration-vanish',
  gone: '-rotate-[70deg] scale-50 opacity-[.09] grayscale',
};

/** A ring is an element of its own: its opacity costs nothing, and a shadow that changes is drawn anew in each frame. */
export const Ring = ({ shadow }: { shadow: string }) => <span className={cn('absolute inset-0 animate-ring rounded-[24%] motion-reduce:animate-none', shadow)} />;

/** An icon that changes does so slowly. One of many waits for its turn, see `tile-motion.tsx`. Its colour comes in one step then, because a filter that changes is drawn anew in each frame. */
export const SLOWLY = 'transition-[opacity,transform,filter] [transition-duration:theme(transitionDuration.state),theme(transitionDuration.state),0s] ease-soft [transition-delay:var(--late,0ms)] motion-reduce:transition-none';

function Mark({ look, size }: { look: Look; size: number }) {
  if (look !== 'done' && look !== 'bad' && look !== 'off' && look !== 'restart') return null;
  const mark = Math.max(14, Math.min(22, Math.round(size * 0.36)));
  const Icon = look === 'done' ? Check : look === 'off' ? Minus : look === 'restart' ? RotateCw : X;
  return (
    <span
      className={cn('absolute flex animate-mark items-center justify-center rounded-full ring-2 ring-background motion-reduce:animate-none', look === 'done' ? 'bg-tone-solid text-white' : look === 'off' ? 'bg-foreground/80 text-background' : 'bg-warning text-background')}
      style={{ width: mark, height: mark, right: -mark * 0.25, bottom: -mark * 0.25 }}
    >
      <Icon style={{ width: mark * 0.68, height: mark * 0.68 }} strokeWidth={3.2} />
    </span>
  );
}

/** The icon with its state. The button around it says all of this in words, so it is hidden from a screen reader. */
export const Picture = memo(function Picture({ item, size, chosen = false, marks = true, waits = false }: { item: Pick<BoardItem, 'name' | 'letters' | 'icon' | 'glyph' | 'look'>; size: number; chosen?: boolean; marks?: boolean; /** An app that needs an answer is dim, as among many others on a board. */ waits?: boolean }) {
  return (
    <span aria-hidden="true" className="relative block shrink-0" style={{ width: size, height: size }}>
      <span
        className={cn(
          'block h-full w-full overflow-hidden rounded-[24%]',
          SLOWLY,
          LOOKS[item.look],
          waits && item.look === 'ask' && !chosen && 'opacity-55',
        )}
      >
        <Face name={item.letters ?? item.name} icon={item.icon} glyph={item.glyph} size={size} />
      </span>
      {chosen ? <Ring shadow={CHOSEN} /> : marks && RING[item.look] && <Ring key={item.look} shadow={RING[item.look]!} />}
      {marks && <Mark look={item.look} size={size} />}
    </span>
  );
});
