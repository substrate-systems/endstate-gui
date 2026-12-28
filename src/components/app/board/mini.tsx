import { cn } from '@/lib/utils';
import { Face } from './face';
import type { BoardItem } from './item';

/** More pictures than this say nothing more. */
const MOST = 240;
/** A picture and its gap, in a height that is given. */
const SMALLEST = 6;

export type MiniItem = Pick<BoardItem, 'key' | 'name' | 'letters' | 'icon'>;

interface MiniProps {
  items: readonly MiniItem[];
  /** The width that they may take. */
  width: number;
  /** The usual number of rows, and the largest size of a picture. */
  rows?: number;
  largest: number;
  /** The height that they may take. Without it, more apps take more rows. */
  height?: number;
  /** How many of them are there. The others keep their place. */
  shown?: number;
  className?: string;
}

/** The apps of a file as small pictures. The words beside it say how many they are. */
export function Mini({ items, width, rows = 4, largest, height, shown = items.length, className }: MiniProps) {
  const least = Math.floor((width + largest / 5) / (largest * 1.2));
  const most = Math.floor(width / (height ? SMALLEST : 9));
  const some = items.slice(0, height ? most * Math.floor(height / SMALLEST) : MOST);
  if (some.length === 0) return null;
  let columns = Math.min(Math.max(least, Math.ceil(some.length / rows)), most);
  if (height) {
    columns = least;
    while (columns < most && Math.ceil(some.length / columns) * (width / columns) > height) columns += 1;
  }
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
      {!height && items.length > MOST && <span className="col-span-full pt-1 text-center text-[12px] text-muted-foreground">+{items.length - MOST}</span>}
    </span>
  );
}
