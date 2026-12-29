import { forwardRef, type ReactNode } from 'react';
import type { ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ARRIVES, GoButton, StepButtons, StepHeading } from '../board/parts';
import { Picture } from '../board/picture';
import { Column } from '../board/room';
import { NowCard } from './setup-progress';

interface UndoApp { key: string; name: string; icon?: string }

/** An undo puts back what was, so its button has no colour of a new setup. */
export const UndoButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <GoButton ref={ref} {...props} className={cn('bg-foreground text-background hover:bg-foreground/85', className)} />
));
UndoButton.displayName = 'UndoButton';

/** An undo puts back whole folders, also with what an app wrote there later. */
export const ReplacesFiles = () => (
  <p>Undo backs up the current files first, then replaces them. What you changed in them after the setup, such as a profile that you saved in an app, is then only in that backup.</p>
);

/** Each app that leaves, by its name: a picture alone does not say enough here. */
function Apps({ apps }: { apps: UndoApp[] }) {
  const isShort = apps.length <= 6;
  return (
    <ul
      aria-label="Apps that leave"
      // The list scrolls in its frame, so the keyboard has to reach it.
      tabIndex={apps.length > 12 ? 0 : undefined}
      className={cn('mx-auto mt-3 max-h-[200px] max-w-[760px] gap-x-5 gap-y-2.5 overflow-y-auto rounded-[20px] border-2 border-border px-5 py-3 lg:mt-7 lg:max-h-[260px] lg:py-4', isShort ? 'flex w-fit flex-wrap justify-center' : 'grid grid-cols-3 lg:grid-cols-4')}
    >
      {apps.map((app) => (
        <li key={app.key} className="flex min-w-0 items-center gap-2.5 text-[14px] leading-snug">
          <Picture item={{ name: app.name, icon: app.icon, look: 'plain' }} size={30} />
          <span className="min-w-0 [overflow-wrap:anywhere]">{app.name}</span>
        </li>
      ))}
    </ul>
  );
}

interface UndoPageProps {
  /** A new step moves the focus to its heading. */
  step: string;
  heading: ReactNode;
  sub?: ReactNode;
  /** The apps that leave this computer. */
  apps?: UndoApp[];
  busy?: boolean;
  /** What Endstate does now, while the undo runs. */
  now?: string;
  /** What comes back, what stays, and what may stay, one line each. */
  children?: ReactNode;
  buttons?: ReactNode;
}

/** One step of an undo: before it, while it runs and after it. */
export function UndoPage({ step, heading, sub, apps = [], busy, now, children, buttons }: UndoPageProps) {
  return (
    <Column aria-busy={busy}>
      <StepHeading step={step} sub={sub}>{heading}</StepHeading>
      {apps.length > 0 && <Apps apps={apps} />}
      {now && <NowCard text={now} />}
      {children && <div className={cn('mx-auto mt-3 max-w-[600px] space-y-2 rounded-[20px] border border-border bg-card px-4 py-3 text-[14px] empty:hidden lg:mt-5 lg:px-5 lg:py-4', ARRIVES)}>{children}</div>}
      {buttons && <StepButtons>{buttons}</StepButtons>}
    </Column>
  );
}
