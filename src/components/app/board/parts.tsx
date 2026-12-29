import { forwardRef, useEffect, useRef, type ReactNode } from 'react';
import { LayoutGrid, List, Search, X } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pill } from '@/components/ui/pill';
import { cn } from '@/lib/utils';
import { useHeadingMotion } from './heading-motion';

/** What comes with a new step. */
export const ARRIVES = 'animate-arrive motion-reduce:animate-none';
/** The same for what stands around something that is still on its way to its place. */
export const ARRIVES_LATE = 'animate-arrive-late motion-reduce:animate-none';

/**
 * The heading of a step. It takes the focus when nothing else has it, which is so after a step change
 * took away the button that the person pressed. A screen reader then says where the person is.
 */
export function StepHeading({ children, sub, afterSub, step, small = false }: { children: ReactNode; sub?: ReactNode; afterSub?: ReactNode; step: string; /** Where the content below needs the room. */ small?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [step]);
  const root = useHeadingMotion(step);
  return (
    <div ref={root} className="relative text-center">
      <h1 ref={heading} tabIndex={-1} className={cn('break-words font-semibold tracking-[-0.032em] outline-none', small ? 'text-[24px] leading-[1.12] lg:text-[30px] lg:leading-[1.12]' : 'text-[34px] leading-[1.12] lg:text-[46px] lg:leading-[1.12]')}>{children}</h1>
      {sub !== undefined && <p className={cn('mx-auto min-h-[1.4em] max-w-[720px] text-balance text-muted-foreground', small ? 'mt-0.5 text-[14px] leading-snug lg:mt-1 lg:text-[15px] lg:leading-snug' : 'mt-1.5 text-[15px] leading-snug lg:mt-3 lg:text-[17px] lg:leading-snug')}>{sub}</p>}
      {afterSub}
    </div>
  );
}

export type View = 'icons' | 'list';

interface ToolsProps {
  search: string;
  onSearch: (value: string) => void;
  view: View;
  onView: (view: View) => void;
  /** Between the search and the view. */
  children?: ReactNode;
}

export function Tools({ search, onSearch, view, onView, children }: ToolsProps) {
  const views = [['icons', 'Icons', LayoutGrid], ['list', 'List', List]] as const;
  const field = useRef<HTMLInputElement>(null);
  return (
    <div className={cn('mt-3 flex items-center justify-between gap-3 lg:mt-5', ARRIVES)}>
      <div className="relative w-full max-w-[220px]">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          ref={field}
          type="text"
          role="searchbox"
          aria-label="Find an app"
          placeholder="Find an app"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !search) return;
            event.stopPropagation();
            onSearch('');
          }}
          className="rounded-full pl-10 pr-9 text-[15px]"
        />
        {search && (
          <Button variant="ghost" size="icon" aria-label="Clear the search" onClick={() => { onSearch(''); field.current?.focus(); }} className="absolute right-1 top-1 h-8 w-8 rounded-full text-muted-foreground">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
      {children}
      <div role="group" aria-label="View" className="flex shrink-0 overflow-hidden rounded-full border border-border">
        {views.map(([id, name, Icon]) => (
          <Button
            key={id}
            variant="ghost"
            aria-pressed={view === id}
            onClick={() => onView(id)}
            className={cn('h-[38px] rounded-none px-4 text-[14px] focus-visible:ring-inset', view === id ? 'bg-tone/20 font-semibold hover:bg-tone/25' : 'text-muted-foreground')}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only lg:not-sr-only">{name}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}

export interface LegendEntry {
  id: string;
  /** Null while it is not known. */
  count: number | null;
  label: string;
  dot: 'solid' | 'soft' | 'ring' | 'warn' | 'faded';
  /** A count that no app on the screen stands for. */
  fixed?: boolean;
}

const DOTS: Record<LegendEntry['dot'], string> = {
  solid: 'bg-tone',
  soft: 'bg-tone/40',
  ring: 'rounded-full border-2 border-tone',
  warn: 'bg-warning',
  faded: 'border-2 border-muted-foreground/60',
};

/** What the tray holds, in numbers. A press shows only these apps. */
export function Legend({ title, label = 'In this save', entries, chosen, onChoose, keep, children }: { title?: string; /** Keeps its place while there is nothing to count. */ keep?: boolean; /** Its name for a screen reader, when it has no title. */ label?: string; entries: LegendEntry[]; chosen: string | null; onChoose: (id: string | null) => void; children?: ReactNode }) {
  if (entries.length === 0 && !children) return keep ? <div className="mt-2 h-[30px] lg:mt-3 lg:h-[33px]" /> : null;
  const inside = (entry: LegendEntry) => (
    <>
      <span aria-hidden="true" className={cn('h-3 w-3 shrink-0 rounded-[4px]', DOTS[entry.dot])} />
      <span className="tabular-nums"><b className="mr-0.5 font-semibold text-foreground">{entry.count ?? '–'}</b> {entry.label}</span>
    </>
  );
  return (
    <div role="group" aria-label={title ?? label} className={cn('mt-2 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-[13px] lg:mt-3 lg:gap-x-3 lg:text-[15px]', ARRIVES)}>
      {title && <span className="mr-1 text-muted-foreground">{title}</span>}
      {entries.map((entry) => entry.fixed || entry.count === null ? (
        <span key={entry.id} className="inline-flex items-center gap-2 px-2.5 py-1 text-muted-foreground">{inside(entry)}</span>
      ) : (
        <Pill
          key={entry.id}
          aria-pressed={chosen === entry.id}
          onClick={() => onChoose(chosen === entry.id ? null : entry.id)}
          className={cn('gap-2 border-transparent py-1 text-[13px] text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground lg:text-[15px]', chosen === entry.id && 'border-tone bg-tone/15 text-foreground')}
        >
          {inside(entry)}
        </Pill>
      ))}
      {children}
    </div>
  );
}

/** The one step that the screen is about. */
export const GoButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <Button ref={ref} {...props} className={cn('h-11 rounded-full bg-tone-solid px-7 text-[16px] font-semibold text-white ring-0 hover:bg-tone-deep hover:ring-0 focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:h-12', className)} />
));
GoButton.displayName = 'GoButton';

export const SideButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <Button ref={ref} variant="secondary" {...props} className={cn('h-11 rounded-full border border-foreground/15 px-6 text-[15px] font-semibold focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:h-12', className)} />
));
SideButton.displayName = 'SideButton';

/** A button of the row that the step before has in the same place, so it does not come again. */
export const StaysInRow = ({ children }: { children: ReactNode }) => <div data-stays className="flex justify-center lg:basis-full">{children}</div>;

/**
 * The buttons of a step. They stay whole at the lower edge of the window when what is above them is
 * longer. The negative margin takes back the space below a `Column`, so that nothing shows under them.
 */
export const StepButtons = ({ children, above, className }: { children: ReactNode; /** What a person has to have seen before they press. It is in sight whenever the buttons are. */ above?: ReactNode; className?: string }) => (
  <div data-testid="step-buttons" data-steps className={cn('sticky -bottom-4 z-10 -mb-4 mt-3 bg-background pb-4 before:pointer-events-none before:absolute before:inset-x-0 before:-top-3 before:h-3 before:bg-gradient-to-t before:from-background lg:-bottom-6 lg:-mb-6 lg:mt-5 lg:pb-6', className)}>
    {above && <div className="mb-2.5 space-y-1 empty:hidden lg:mb-3 lg:space-y-2">{above}</div>}
    <div data-row className="flex flex-wrap items-center justify-center gap-2.5 motion-safe:[&>:not([data-stays])]:animate-arrive">{children}</div>
  </div>
);
