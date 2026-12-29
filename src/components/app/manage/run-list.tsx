import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { prefersReducedMotion } from '@/lib/motion';
import type { AppRow } from '@/lib/manage-known';
import type { RunGroup } from '@/lib/update-words';
import { cn } from '@/lib/utils';
import { useRoom } from '../board/room';
import { AppIcon } from './app-icon';
import { MoreBelow, useMoreBelow } from './more-below';

interface RunListProps {
  name: string;
  groups: RunGroup[];
  /** The row of an app from the last look, which has its icon. */
  rowOf: (app: RunGroup['apps'][number]['app']) => AppRow | undefined;
  onRepeat: (keys: string[]) => void;
  /** The group whose button stands below the list. */
  main?: RunGroup;
}

/** The apps of a preview or of the results, each with a line that says what happens or happened to it. */
export function RunList({ name, groups, rowOf, onRepeat, main }: RunListProps) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [opened, setOpened] = useState(false);
  const { height } = useRoom();
  const { more, measure } = useMoreBelow(scroller);
  const showMore = () => {
    scroller!.scrollBy({ top: scroller!.clientHeight * 0.8, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    // The button goes away at the end.
    scroller!.focus({ preventScroll: true });
  };

  return (
    <div className="relative w-full overflow-hidden rounded-[20px] border-2 border-manage/30 bg-manage/[0.045] lg:rounded-[26px]">
      {/* As high as its apps, until it would push the buttons out of the window. Nothing in the list needs a stop
          of the Tab key, so the area itself has one to scroll with the keys. */}
      <div ref={setScroller} onScroll={measure} role="region" aria-label={name} tabIndex={0} style={{ maxHeight: height - 4 }} className="space-y-5 overflow-y-auto px-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:px-6 lg:py-5">
        {groups.map((group) => (
          <section key={group.id} aria-label={`${group.title}, ${group.apps.length}`}>
            <div className="mb-1.5 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
              <h2 className="text-[15px] font-semibold tabular-nums">
                {group.folded ? (
                  <Button variant="ghost" size="sm" aria-expanded={opened} className="-ml-3 gap-2 rounded-full px-3 text-[15px] font-semibold" onClick={() => setOpened(!opened)}>
                    {group.title}, {group.apps.length}
                    <ChevronDown className={cn('h-4 w-4 transition-transform motion-reduce:transition-none', opened && 'rotate-180')} aria-hidden="true" />
                  </Button>
                ) : `${group.title}, ${group.apps.length}`}
              </h2>
              {group.repeat && group !== main && <Button variant="secondary" size="sm" className="rounded-full" onClick={() => onRepeat(group.apps.map(({ app }) => app.key))}>{group.repeat}</Button>}
            </div>
            {(!group.folded || opened) && <ul className={group.trouble ? 'divide-y divide-border border-y border-border' : 'grid gap-x-6 lg:grid-cols-2'}>
              {group.apps.map(({ app, note, tag, again }) => (
                <li key={app.key} className="flex min-w-0 items-center gap-3.5 py-2">
                  <AppIcon row={rowOf(app) ?? { ...app, manual: false, update: { kind: 'none' } }} size={40} marks={false} />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words text-[15px] font-medium leading-snug">{app.name}</p>
                    {note && <p className={cn('break-words text-[13px] leading-snug', group.trouble ? 'text-status-warning' : 'text-muted-foreground')}>{note}</p>}
                  </div>
                  {tag && <span className="shrink-0 rounded-full border border-manage/50 px-2.5 py-0.5 text-xs">{tag}</span>}
                  {/* One app alone has the button below the list. */}
                  {group.trouble && again && group.apps.length > 1 && <Button variant="secondary" size="sm" className="shrink-0 rounded-full border border-foreground/15" aria-label={`Try again: ${app.name}`} onClick={() => onRepeat([app.key])}>Try again</Button>}
                </li>
              ))}
            </ul>}
          </section>
        ))}
      </div>
      {more && <MoreBelow onClick={showMore} />}
    </div>
  );
}
