import { memo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BoardItem, Look } from './item';

/** The letters for an app without an icon: of its first two words, or the first two of its name. */
export function lettersOf(name: string): string {
  const [first = ['?'], second] = (name.match(/[\p{L}\p{N}]+/gu) ?? []).map((word) => Array.from(word));
  return (second ? first[0] + second[0] : first.slice(0, 2).join('')).toUpperCase();
}

/** The same name always gets the same colour. */
function hueOf(name: string): number {
  let hash = 7;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return hash % 360;
}

const RING: Partial<Record<Look, string>> = {
  ask: 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--tone))]',
  look: 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--warning))]',
  bad: 'shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--warning))]',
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
  const [broken, setBroken] = useState(false);
  return (
    <span aria-hidden="true" className="relative block shrink-0" style={{ width: size, height: size }}>
      <span
        className={cn(
          'block h-full w-full overflow-hidden rounded-[24%] transition duration-200 motion-reduce:transition-none',
          item.look === 'out' && 'opacity-35 grayscale',
          item.look === 'busy' && 'animate-pulse motion-reduce:animate-none',
          marks && RING[item.look],
          chosen && 'shadow-[0_0_0_3px_hsl(var(--background)),0_0_0_6px_hsl(var(--foreground))]',
        )}
      >
        {item.icon && !broken ? (
          <img src={item.icon} alt="" draggable={false} decoding="async" onError={() => setBroken(true)} className="h-full w-full object-contain" />
        ) : (
          <span
            className="flex h-full w-full select-none items-center justify-center font-semibold text-white"
            style={{ background: `hsl(${hueOf(item.letters ?? item.name)} 26% 30%)`, fontSize: Math.round(size * 0.36) }}
          >
            {lettersOf(item.letters ?? item.name)}
          </span>
        )}
      </span>
      {marks && <Mark look={item.look} size={size} />}
    </span>
  );
});
