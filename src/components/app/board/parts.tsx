import { forwardRef, useEffect, useRef, type ReactNode } from 'react';
import { ArrowUp, Check, CircleHelp, LayoutGrid, List, RotateCw, Search, X } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pill } from '@/components/ui/pill';
import { cn } from '@/lib/utils';
import { useHeadingMotion } from './heading-motion';
import { useRoom } from './room';
import { WorkRing } from './work-ring';

/** What comes with a new step. */
export const ARRIVES = 'animate-arrive motion-reduce:animate-none';
/** The same for what stands around something that is still on its way to its place. */
export const ARRIVES_LATE = 'animate-arrive-late motion-reduce:animate-none';

/**
 * The heading of a step. It takes the focus when nothing else has it, which is so after a step change
 * took away the button that the person pressed. A screen reader then says where the person is.
 */
export function StepHeading({ children, sub, afterSub, step, small = false, middle = false, question = false }: { children: ReactNode; sub?: ReactNode; afterSub?: ReactNode; step: string; /** Where the content below needs the room. */ small?: boolean; /** Above the file of a save that is not there yet. */ middle?: boolean; /** One of a row of questions, with its own picture above it. */ question?: boolean }) {
  const heading = useStepFocus(step);
  const root = useHeadingMotion(step);
  const { close } = useRoom();
  return (
    <div ref={root} className="relative text-center">
      <h1 ref={heading} tabIndex={-1} className={cn('break-words font-semibold tracking-[-0.032em] outline-none', small ? 'text-[24px] leading-[1.12] lg:text-[30px] lg:leading-[1.12]' : question ? 'text-[27px] leading-[1.12] lg:text-[36px] lg:leading-[1.12]' : middle ? 'text-[30px] leading-[1.12] lg:text-[38px] lg:leading-[1.12]' : 'text-[34px] leading-[1.08] lg:text-[46px] lg:leading-[1.08]')}>{children}</h1>
      {/* A button in this line does not make it higher, so nothing below it moves when the button comes and goes. */}
      {sub !== undefined && <p className={cn('mx-auto min-h-[1.4em] text-balance text-muted-foreground [&_button]:-my-1.5', close ? 'max-w-[940px]' : 'max-w-[720px]', small ? 'mt-0.5 text-[14px] leading-snug lg:mt-1 lg:text-[15px] lg:leading-snug' : middle ? 'mt-1 text-[15px] leading-snug lg:mt-1.5 lg:text-[17px] lg:leading-snug' : 'mt-1.5 text-[15px] leading-snug lg:mt-2.5 lg:text-[17px] lg:leading-snug')}>{sub}</p>}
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

export interface ToolsProps {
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
  const { close } = useRoom();
  return (
    <div className={cn('flex items-center justify-between gap-3', close ? 'mt-2 lg:mt-2.5' : 'mt-3 lg:mt-5', ARRIVES)}>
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
          className="rounded-full border-muted-foreground/[0.32] bg-panel pl-10 pr-9 text-[14.5px]"
        />
        {search && (
          <Button variant="ghost" size="icon" aria-label="Clear the search" onClick={() => { onSearch(''); field.current?.focus(); }} className="absolute right-1 top-1 h-8 w-8 rounded-full text-muted-foreground">
            <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-foreground/15 text-foreground"><X className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" /></span>
          </Button>
        )}
      </div>}
      {children}
      <div role="group" aria-label="View" className="flex shrink-0 overflow-hidden rounded-full border border-foreground/20">
        {views.map(([id, name, Icon]) => (
          <Button
            key={id}
            variant="ghost"
            aria-pressed={view === id}
            onClick={() => onView(id)}
            className={cn('h-[38px] gap-[7px] rounded-none px-[11px] text-[13.5px] focus-visible:ring-inset lg:px-[15px]', view === id ? 'bg-tone/[0.26] font-semibold hover:bg-tone/[0.32]' : 'text-foreground/[0.72]')}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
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
  mark: CountMark;
  /** A count that no app on the screen stands for. */
  fixed?: boolean;
}

/**
 * What stands before a count. The colour is never alone: each mark has its own shape.
 * `solid`: what this page is about. `done`: here already, or with an update. `soft`: a part of the first. `ring`: waits
 * for the person, or changed. `kept`: stays on its version. `restart`, `blocked`, `unknown`: an arrow or a question mark in
 * a circle, and the one for a restart is amber. `warn`: went wrong. `faded`: not part of it. `dashed`: in the hands of the person.
 */
export type CountMark = 'solid' | 'done' | 'soft' | 'ring' | 'kept' | 'restart' | 'blocked' | 'unknown' | 'warn' | 'faded' | 'dashed';

const MARKS: Record<Exclude<CountMark, 'restart' | 'blocked' | 'unknown'>, string> = {
  solid: 'rounded-[4px] bg-tone',
  done: 'rounded-full bg-tone',
  soft: 'rounded-[4px] bg-tone/45',
  ring: 'rounded-[4px] border-[2.5px] border-tone',
  kept: 'rounded-full border-2 border-tone',
  warn: 'rounded-[4px] bg-status-warning',
  faded: 'rounded-[4px] bg-muted-foreground/40',
  dashed: 'rounded-[4px] border-2 border-dashed border-foreground/60',
};

function Mark({ mark }: { mark: CountMark }) {
  if (mark === 'restart') return <span aria-hidden="true" className="flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full bg-warning text-background"><RotateCw className="h-[10px] w-[10px]" strokeWidth={3.2} /></span>;
  if (mark === 'blocked') return <ArrowUp className="h-[14px] w-[14px] shrink-0 rounded-full border border-tone text-tone" strokeWidth={2.6} aria-hidden="true" />;
  if (mark === 'unknown') return <CircleHelp className="h-[14px] w-[14px] shrink-0 text-muted-foreground" aria-hidden="true" />;
  return <span aria-hidden="true" className={cn('h-[13px] w-[13px] shrink-0', MARKS[mark])} />;
}

const COUNT = 'inline-flex h-8 items-center gap-[7px] whitespace-nowrap rounded-full px-[9px] text-[13.5px] font-medium lg:h-10 lg:px-3.5 lg:text-[15px]';

/** What the page holds, in numbers. A press shows only these apps, and a second one shows all again. */
export function Legend({ title, label = 'In this save', entries, chosen, onChoose, keep, children }: { title?: string; /** Keeps its place while there is nothing to count. */ keep?: boolean; /** Its name for a screen reader, when it has no title. */ label?: string; entries: LegendEntry[]; chosen: string | null; onChoose: (id: string | null) => void; children?: ReactNode }) {
  const { close } = useRoom();
  if (entries.length === 0 && !children) return keep ? <div className={close ? 'mt-1 h-7 lg:mt-2 lg:h-8' : 'mt-1.5 h-8 lg:mt-2.5 lg:h-10'} /> : null;
  const inside = (entry: LegendEntry) => (
    <>
      <Mark mark={entry.mark} />
      <span className="tabular-nums"><b className="font-[650] text-foreground">{entry.count ?? '–'}</b> {entry.label}</span>
    </>
  );
  // Five counts of Manage need a little more than the width of the apps.
  return (
    <div data-lines role="group" aria-label={title ?? label} className={cn('flex flex-wrap items-center justify-center', close ? 'mt-1 lg:-mx-14 lg:mt-2 [&>*]:h-7 [&>*]:px-2 [&>*]:text-[13px] lg:[&>*]:h-8 lg:[&>*]:px-2 lg:[&>*]:text-[13.5px]' : cn('mt-1.5 lg:-mx-5 lg:mt-2.5', entries.length > 5 ? '[&>*]:lg:px-2.5 [&>*]:lg:text-[14px]' : 'gap-x-0.5 lg:gap-x-1.5'), ARRIVES)}>
      {title && <span className="mr-1 text-[13.5px] text-muted-foreground lg:text-[15px]">{title}</span>}
      {entries.map((entry) => entry.fixed || entry.count === null ? (
        <span key={entry.id} className={cn(COUNT, 'text-foreground/85')}>{inside(entry)}</span>
      ) : (
        <Pill
          key={entry.id}
          aria-pressed={chosen === entry.id}
          onClick={() => onChoose(chosen === entry.id ? null : entry.id)}
          className={cn(COUNT, 'border-transparent py-0 hover:bg-secondary hover:text-foreground', chosen === entry.id ? 'border-tone bg-tone/[0.24] text-foreground hover:bg-tone/[0.24]' : 'text-foreground/85')}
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
  <Button ref={ref} {...props} className={cn('h-11 rounded-full bg-tone-solid px-[26px] text-[16px] font-semibold text-white ring-0 hover:bg-tone-deep hover:ring-0 focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:h-12', className)} />
));
GoButton.displayName = 'GoButton';

/** The look of a button that is not the one step of the page. */
const QUIET_BUTTON = 'border border-muted-foreground/[0.32] bg-card text-foreground hover:bg-muted';

export const SideButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <Button ref={ref} variant="secondary" {...props} className={cn(QUIET_BUTTON, 'h-11 rounded-full px-[26px] text-[16px] font-semibold focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:h-12', className)} />
));
SideButton.displayName = 'SideButton';

/**
 * The buttons of a step. They stay whole at the lower edge of the window when what is above them is
 * longer. The negative margin takes back the space below a `Column`, so that nothing shows under them.
 */
export const StepButtons = ({ children, above, low, className }: { children: ReactNode; /** What a person has to have seen before they press. It is in sight whenever the buttons are. */ above?: ReactNode; /** Quiet buttons in a row of their own. */ low?: ReactNode; className?: string }) => (
  <div data-testid="step-buttons" data-steps className={cn('sticky -bottom-4 z-10 -mb-4 mt-3 bg-background pb-4 before:pointer-events-none before:absolute before:inset-x-0 before:-top-3 before:h-3 before:bg-gradient-to-t before:from-background lg:-mx-14 lg:px-14', useRoom().close ? 'lg:mt-3' : 'lg:-bottom-6 lg:-mb-6 lg:mt-5 lg:pb-6', className)}>
    {above && <div className="mb-2.5 space-y-1 empty:hidden lg:mb-3 lg:space-y-2">{above}</div>}
    <div data-row className="flex flex-wrap items-center justify-center gap-2.5 motion-safe:[&>*]:animate-arrive">{children}</div>
    {low && <div data-low className="mt-1 flex min-h-9 flex-wrap items-center justify-center gap-x-1 empty:hidden lg:mt-1.5">{low}</div>}
  </div>
);

/**
 * A button that shows its own work: the ring comes in its place, and its words come back when the work ends. It keeps
 * its size and the focus, so nothing on the page moves.
 */
export const WorkingButton = forwardRef<HTMLButtonElement, Omit<ButtonProps, 'variant' | 'size'> & { working: boolean; /** The work went well, and the button goes in a moment. */ done?: boolean; /** Beside a heading. */ big?: boolean }>(({ working, done, big, disabled, className, children, ...props }, ref) => {
  return (
    <Button
      ref={ref} variant="secondary" size="sm" aria-disabled={disabled || working || undefined} aria-busy={working || undefined}
      {...{ ...props, onClick: disabled || working ? undefined : props.onClick }}
      className={cn(QUIET_BUTTON, 'relative shrink-0 rounded-full font-semibold', big ? 'h-10 px-5 text-[14.5px]' : 'h-[38px] px-[18px] text-[14px]', disabled && !working && 'opacity-50', className)}
    >
      <span className={cn(working && 'invisible')}>{children}</span>
      {working && done && <Check aria-hidden="true" className="absolute left-1/2 top-1/2 -ml-2.5 -mt-2.5 h-5 w-5 animate-in text-tone zoom-in-50 motion-reduce:animate-none" />}
      {working && !done && <WorkRing className="absolute left-1/2 top-1/2 -ml-2.5 -mt-2.5" />}
    </Button>
  );
});
WorkingButton.displayName = 'WorkingButton';

/** One of the quiet buttons below the others. */
export const LowButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <Button ref={ref} variant="ghost" {...props} className={cn('h-9 rounded-full px-3.5 text-[14px] font-medium text-foreground/85 hover:bg-secondary hover:text-foreground lg:h-10 lg:text-[15px]', className)} />
));
LowButton.displayName = 'LowButton';
