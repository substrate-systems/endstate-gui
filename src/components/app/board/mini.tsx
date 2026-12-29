import { useLayoutEffect, useRef } from 'react';
import { MS, slideAll, type Box } from '@/lib/motion';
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
  /** Those that are there, by key. The others keep their place. Without it, all are there. */
  inside?: ReadonlySet<string>;
  /** Where one comes from when it gets there. */
  from?: (key: string) => Box | undefined;
  className?: string;
}

/** The apps of a file as small pictures. The words beside it say how many they are. */
export function Mini({ items, width, rows = 4, largest, height, inside, from, className }: MiniProps) {
  const least = Math.floor((width + largest / 5) / (largest * 1.2));
  const most = Math.floor(width / (height ? SMALLEST : 9));
  const some = items.slice(0, height ? most * Math.floor(height / SMALLEST) : MOST);
  const area = useRef<HTMLSpanElement>(null);
  const were = useRef(inside);
  useLayoutEffect(() => {
    const before = were.current;
    were.current = inside;
    if (!from || !inside || !before || !area.current || inside === before) return;
    const pictures = area.current.children;
    slideAll(some.flatMap(({ key }, i) => {
      const start = inside.has(key) && !before.has(key) ? from(key) : undefined;
      return start ? [{ element: pictures[i], from: start }] : [];
    }), MS.seat, 'pack');
  });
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
    <span ref={area} aria-hidden="true" className={cn('grid justify-center', className)} style={{ gridTemplateColumns: `repeat(${Math.min(columns, some.length)}, ${size}px)`, gap }}>
      {some.map(({ key, name, letters, icon }) => (
        <span
          key={key}
          className={cn('block overflow-hidden rounded-[24%]', inside && !inside.has(key) && 'opacity-0')}
          style={{ width: size, height: size }}
        >
          <Face name={letters ?? name} icon={icon} size={size} />
        </span>
      ))}
      {!height && items.length > MOST && <span className="col-span-full pt-1 text-center text-[12px] text-muted-foreground">+{items.length - MOST}</span>}
    </span>
  );
}
