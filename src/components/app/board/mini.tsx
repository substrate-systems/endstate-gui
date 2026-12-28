import { cn } from '@/lib/utils';
import { Face } from './face';
import type { BoardItem } from './item';

/** More pictures than this say nothing more. */
const MOST = 240;

export type MiniItem = Pick<BoardItem, 'key' | 'name' | 'letters' | 'icon'>;

interface MiniProps {
  items: readonly MiniItem[];
  /** The width that they may take. */
  width: number;
  /** The usual number of rows, and the largest size of a picture. */
  rows: number;
  largest: number;
  /** How many of them are there. The others keep their place. */
  shown?: number;
  className?: string;
}

/** The apps of a file as small pictures. The words beside it say how many they are. */
export function Mini({ items, width, rows, largest, shown = items.length, className }: MiniProps) {
  const some = items.slice(0, MOST);
  if (some.length === 0) return null;
  const least = Math.floor((width + largest / 5) / (largest * 1.2));
  const columns = Math.min(Math.max(least, Math.ceil(some.length / rows)), Math.floor(width / 9));
  const pitch = Math.min(largest * 1.2, width / columns);
  const gap = Math.max(1.5, Math.round(pitch / 6));
  const size = Math.floor(pitch - gap);
  return (
    <span aria-hidden="true" className={cn('grid justify-center', className)} style={{ gridTemplateColumns: `repeat(${Math.min(columns, some.length)}, ${size}px)`, gap }}>
      {some.map(({ key, name, letters, icon }, i) => (
        <span
          key={key}
          className={cn('block overflow-hidden rounded-[24%] transition duration-[450ms] ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none', i >= shown && 'scale-[.4] opacity-0')}
          style={{ width: size, height: size }}
        >
          <Face name={letters ?? name} icon={icon} size={size} />
        </span>
      ))}
      {items.length > MOST && <span className="col-span-full pt-1 text-center text-[12px] text-muted-foreground">+{items.length - MOST}</span>}
    </span>
  );
}
