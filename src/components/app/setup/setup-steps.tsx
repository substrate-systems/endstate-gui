import { type AppEvent, getActivityRowLabel, getColorClasses } from '@/lib/apply-utils';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { formatAppIdentity } from '@/lib/app-identity';
import { sourceName } from '@/lib/source-names';
import { cn } from '@/lib/utils';

const clock = (at: number): string => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

interface SetupStepsProps {
  events: readonly AppEvent[];
  notesOf?: (event: AppEvent) => string[];
  /** While the engine works, what it just did stands at the top. */
  newestFirst?: boolean;
}

/** What the engine said, line by line: when, what it is about, and what happened to it. */
export function SetupSteps({ events, notesOf, newestFirst }: SetupStepsProps) {
  const lines = events.map((event, index) => ({ event, key: `${event.app}-${index}` }));
  if (newestFirst) lines.reverse();
  return (
    <ul>
      {lines.map(({ event, key }) => {
        const { shortLabel, color } = getActivityRowLabel(event, 'apply');
        const isApp = !event.kind || event.kind === 'app';
        return (
          <li key={key} className="flex min-h-8 items-baseline gap-3.5 border-b border-border/60 px-2 py-1.5 last:border-b-0" title={event.title}>
            {event.timestamp !== undefined && newestFirst && <time className="shrink-0 tabular-nums text-muted-foreground">{clock(event.timestamp)}</time>}
            <span className="w-2/5 shrink-0 font-semibold [overflow-wrap:anywhere]">{event.name || formatAppIdentity(event.app)}</span>
            <div className="min-w-0 flex-1 text-muted-foreground [overflow-wrap:anywhere]">
              <span className={cn((color === 'error' || color === 'warn') && getColorClasses(color).text)}>{shortLabel.charAt(0) + shortLabel.slice(1).toLowerCase()}</span>
              {isApp && event.driver && event.statusKey === 'installed' && ` from ${sourceName(event.driver)}`}
              {event.secondary && ` · ${event.secondary}`}
              {notesOf?.(event).map((note) => <span key={note} className="block">{note}</span>)}
              {/* The engine's own words on a failure. A hover title reaches no keyboard and no screen reader. */}
              {event.restoreStatus === 'failed' && event.title && (
                <DetailsDisclosure><p className="whitespace-pre-line text-[12px]">{event.title}</p></DetailsDisclosure>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
