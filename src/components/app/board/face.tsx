import { memo, useEffect, useState } from 'react';
import { motionAllowed } from '@/lib/motion';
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

const CHANGE_MS = 450;
/** Letters on a smaller picture are only dirt. */
const LEAST_LETTERS = 20;

/** The icon of an app, or its letters. An icon that comes later takes the place of the letters slowly. */
export const Face = memo(function Face({ name, icon, size }: { name: string; icon?: string; size: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const picture = icon && icon !== broken ? icon : undefined;
  const [showed, setShowed] = useState(picture);
  // The letters stay below the icon until it is there.
  const changes = !!picture && !showed && motionAllowed();
  useEffect(() => {
    if (!changes) return setShowed(picture);
    const end = setTimeout(() => setShowed(picture), CHANGE_MS);
    return () => clearTimeout(end);
  }, [changes, picture]);

  return (
    <span className="relative block h-full w-full">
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
