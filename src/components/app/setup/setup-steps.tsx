import { type AppEvent, getActivityRowLabel, getColorClasses } from '@/lib/apply-utils';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { formatAppIdentity } from '@/lib/app-identity';

/** What the engine said, line by line, with its own words for the state. */
export function SetupSteps({ events, notesOf }: { events: readonly AppEvent[]; notesOf?: (event: AppEvent) => string[] }) {
  return (
    <ul className="space-y-1">
      {events.map((event, index) => {
        const { shortLabel, color } = getActivityRowLabel(event, 'apply');
        return (
          <li key={`${event.app}-${index}`} className="flex items-baseline gap-2.5" title={event.title}>
            <span className={`w-24 shrink-0 text-right text-[12px] font-medium ${getColorClasses(color).text}`}>{shortLabel}</span>
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {event.name || formatAppIdentity(event.app)}
              {event.secondary && <span className="text-muted-foreground"> · {event.secondary}</span>}
              {notesOf?.(event).map((note) => <span key={note} className="block text-muted-foreground">{note}</span>)}
              {/* The engine's own words on a failure. A hover title reaches no keyboard and no screen reader. */}
              {event.restoreStatus === 'failed' && event.title && (
                <DetailsDisclosure><p className="whitespace-pre-line text-[12px] text-muted-foreground">{event.title}</p></DetailsDisclosure>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
