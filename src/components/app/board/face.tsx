import { memo, useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { motionAllowed, MS } from '@/lib/motion';
import { cn } from '@/lib/utils';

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

/** Letters on a smaller picture are only dirt. */
const LEAST_LETTERS = 20;

/** The icon of an app, or its letters. An icon that comes later takes the place of the letters slowly. */
export const Face = memo(function Face({ name, icon, glyph: Glyph, size }: { name: string; icon?: string; glyph?: LucideIcon; size: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const picture = icon && icon !== broken ? icon : undefined;
  const [showed, setShowed] = useState(picture);
  // The letters stay below the icon until it is there.
  const changes = !!picture && !showed && motionAllowed();
  useEffect(() => {
    if (!changes) return setShowed(picture);
    const end = setTimeout(() => setShowed(picture), MS.state);
    return () => clearTimeout(end);
  }, [changes, picture]);

  if (Glyph && !picture) return <span className="flex h-full w-full items-center justify-center bg-tone/30"><Glyph style={{ width: size * 0.5, height: size * 0.5 }} strokeWidth={1.75} /></span>;
  return (
    // On light colours a white icon has a thin edge.
    <span className={cn('relative block h-full w-full', picture && 'light:after:absolute light:after:inset-0 light:after:rounded-[24%] light:after:shadow-[inset_0_0_0_1px_hsl(var(--foreground)/0.06)]')}>
      {(!picture || changes) && (
        <span
          className={cn('absolute inset-0 flex select-none items-center justify-center font-semibold text-white', changes && 'animate-fade-out')}
          style={{ background: `hsl(${hueOf(name)} 26% 30%)`, fontSize: Math.round(size * 0.36) }}
        >
          {size >= LEAST_LETTERS && lettersOf(name)}
        </span>
      )}
      {picture && <img src={picture} alt="" draggable={false} decoding="async" onError={() => setBroken(picture)} className={cn('relative h-full w-full object-contain', changes && 'animate-fade-in')} />}
    </span>
  );
});
