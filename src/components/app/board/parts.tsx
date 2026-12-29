import { forwardRef, useEffect, useRef, type ReactNode } from 'react';
import { Check, LayoutGrid, List, Search, X } from 'lucide-react';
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
  const heading = useStepFocus(step);
  const root = useHeadingMotion(step);
  return (
    <div ref={root} className="relative text-center">
      <h1 ref={heading} tabIndex={-1} className={cn('break-words font-semibold tracking-[-0.032em] outline-none', small ? 'text-[24px] leading-[1.12] lg:text-[30px] lg:leading-[1.12]' : 'text-[34px] leading-[1.12] lg:text-[46px] lg:leading-[1.12]')}>{children}</h1>
      {/* A button in this line does not make it higher, so nothing below it moves when the button comes and goes. */}
      {sub !== undefined && <p className={cn('mx-auto min-h-[1.4em] max-w-[720px] text-balance text-muted-foreground [&_button]:-my-1.5', small ? 'mt-0.5 text-[14px] leading-snug lg:mt-1 lg:text-[15px] lg:leading-snug' : 'mt-1.5 text-[15px] leading-snug lg:mt-3 lg:text-[17px] lg:leading-snug')}>{sub}</p>}
      {afterSub}
    </div>
  );
}

function useStepFocus(step: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [step]);
  return heading;
}

/** The heading of a page that is one long list. What a person can do about the whole list stands beside it, in sight at every place of the list. */
export function ListHeading({ title, sub, step, children }: { title: ReactNode; sub?: ReactNode; step: string; children?: ReactNode }) {
  const heading = useStepFocus(step);
  return (
    <div className={cn('text-left', ARRIVES)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 ref={heading} tabIndex={-1} className="min-w-0 break-words text-[22px] font-semibold leading-tight tracking-[-0.02em] outline-none lg:text-[26px]">{title}</h1>
        <div className="flex shrink-0 items-center gap-2">{children}</div>
      </div>
      {sub && <p className="mt-1 text-[14px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

export type View = 'icons' | 'list';

interface ToolsProps {
  search: string;
  /** Absent when every name is in sight already. */
  onSearch?: (value: string) => void;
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
      {!onSearch ? <span /> : <div className="relative w-full max-w-[220px]">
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
      </div>}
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

/** Which things the list shows: all, the apps of a person, or what other programs need. */
export type Kind = 'all' | 'app' | 'part' | 'settings';

const KINDS: ReadonlyArray<readonly [Kind, string]> = [['all', 'Everything'], ['app', 'Apps'], ['part', 'Tools and libraries'], ['settings', 'System settings']];

/** Between the search and the view, in the list alone. */
export function KindChips({ kind, onKind, has = ['app', 'part'] }: { kind: Kind; onKind: (kind: Kind) => void; /** The kinds that this list has. */ has?: readonly Kind[] }) {
  return (
    <div role="group" aria-label="What to show" className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 overflow-hidden max-lg:hidden">
      {KINDS.filter(([id]) => id === 'all' || has.includes(id)).map(([id, name]) => (
        <Pill key={id} aria-pressed={kind === id} onClick={() => onKind(id)} className={cn('h-9 whitespace-nowrap border-foreground/15 px-3.5 text-[14px]', kind === id ? 'border-tone bg-tone/20 font-semibold text-foreground' : 'text-foreground/75 hover:bg-foreground/[0.07]')}>{name}</Pill>
      ))}
    </div>
  );
}

export interface LegendEntry {
  id: string;
  /** Null while it is not known. */
  count: number | null;
  label: string;
  /** `done`: here and checked. `ring`: waits for the person. `dashed`: in the hands of the person, or not known. */
  dot: 'solid' | 'done' | 'soft' | 'ring' | 'warn' | 'faded' | 'dashed';
  /** A count that no app on the screen stands for. */
  fixed?: boolean;
}

const DOTS: Record<LegendEntry['dot'], string> = {
  solid: 'bg-tone',
  done: 'rounded-full bg-tone',
  soft: 'bg-tone/40',
  ring: 'border-2 border-tone',
  warn: 'bg-warning',
  faded: 'bg-muted-foreground/50',
  dashed: 'border-2 border-dashed border-muted-foreground',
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
  // Six or seven counts have room in one line at the usual size of the window.
  const isMany = entries.length > 5;
  return (
    <div role="group" aria-label={title ?? label} className={cn('mt-2 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-[13px] lg:mt-3', isMany ? 'lg:gap-x-0 lg:text-[14px]' : 'lg:gap-x-3 lg:text-[15px]', ARRIVES)}>
      {title && <span className="mr-1 text-muted-foreground">{title}</span>}
      {entries.map((entry) => entry.fixed || entry.count === null ? (
        <span key={entry.id} className="inline-flex items-center gap-2 px-2.5 py-1 text-muted-foreground">{inside(entry)}</span>
      ) : (
        <Pill
          key={entry.id}
          aria-pressed={chosen === entry.id}
          onClick={() => onChoose(chosen === entry.id ? null : entry.id)}
          className={cn('gap-2 border-transparent py-1 text-[13px] text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground', isMany ? 'lg:px-2.5 lg:text-[14px]' : 'lg:text-[15px]', chosen === entry.id && 'border-tone bg-tone/15 text-foreground')}
        >
          {inside(entry)}
        </Pill>
      ))}
      {children}
    </div>
  );
}

/** A button at the end of the line below the heading. It is about that line, for example "See them". */
export const HEAD_PILL = 'ml-1 border-tone/60 bg-tone/[0.16] px-3 py-1 text-[13.5px] font-medium text-foreground hover:bg-tone/25';

/** The one step that the screen is about. */
export const GoButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <Button ref={ref} {...props} className={cn('h-11 rounded-full bg-tone-solid px-7 text-[16px] font-semibold text-white ring-0 hover:bg-tone-deep hover:ring-0 focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:h-12', className)} />
));
GoButton.displayName = 'GoButton';

export const SideButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <Button ref={ref} variant="secondary" {...props} className={cn('h-11 rounded-full border border-foreground/15 px-6 text-[15px] font-semibold focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:h-12', className)} />
));
SideButton.displayName = 'SideButton';

/**
 * The buttons of a step. They stay whole at the lower edge of the window when what is above them is
 * longer. The negative margin takes back the space below a `Column`, so that nothing shows under them.
 */
export const StepButtons = ({ children, above, low, className }: { children: ReactNode; /** What a person has to have seen before they press. It is in sight whenever the buttons are. */ above?: ReactNode; /** Quiet buttons in a row of their own. */ low?: ReactNode; className?: string }) => (
  <div data-testid="step-buttons" data-steps className={cn('sticky -bottom-4 z-10 -mb-4 mt-3 bg-background pb-4 before:pointer-events-none before:absolute before:inset-x-0 before:-top-3 before:h-3 before:bg-gradient-to-t before:from-background lg:-bottom-6 lg:-mb-6 lg:mt-5 lg:pb-6', className)}>
    {above && <div className="mb-2.5 space-y-1 empty:hidden lg:mb-3 lg:space-y-2">{above}</div>}
    <div data-row className="flex flex-wrap items-center justify-center gap-2.5 motion-safe:[&>:not([data-stays])]:animate-arrive">{children}</div>
    {low && <div data-low className="mt-1 flex min-h-9 flex-wrap items-center justify-center gap-x-1 empty:hidden lg:mt-1.5">{low}</div>}
  </div>
);

/** One of the quiet buttons below the others. */
/**
 * A button that shows its own work: the ring comes in its place, and its words come back when the work ends. It keeps
 * its size and the focus, so nothing on the page moves.
 */
export function WorkingButton({ working, done, big, disabled, className, children, ...props }: Omit<ButtonProps, 'variant' | 'size'> & { working: boolean; /** The work went well, and the button goes in a moment. */ done?: boolean; /** Beside a heading. */ big?: boolean }) {
  return (
    <Button
      variant="secondary" size="sm" aria-disabled={disabled || working || undefined} aria-busy={working || undefined}
      {...{ ...props, onClick: disabled || working ? undefined : props.onClick }}
      className={cn('relative shrink-0 rounded-full border border-foreground/15 font-semibold', big ? 'h-10 px-5 text-[14.5px]' : 'h-[38px] px-4 text-[14px]', disabled && !working && 'opacity-50', className)}
    >
      <span className={cn(working && 'invisible')}>{children}</span>
      {working && done && <Check aria-hidden="true" className="absolute left-1/2 top-1/2 -ml-2.5 -mt-2.5 h-5 w-5 animate-in text-tone zoom-in-50 motion-reduce:animate-none" />}
      {working && !done && <span aria-hidden="true" className="absolute left-1/2 top-1/2 -ml-2.5 -mt-2.5 h-5 w-5 animate-[spin_.8s_linear_infinite] rounded-full border-2 border-tone/30 border-t-tone motion-reduce:animate-[spin_2.4s_linear_infinite]" />}
    </Button>
  );
}

export const LowButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <Button ref={ref} variant="ghost" {...props} className={cn('h-9 rounded-full px-4 text-[14px] font-medium text-foreground/75 hover:text-foreground', className)} />
));
LowButton.displayName = 'LowButton';
