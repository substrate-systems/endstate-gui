import { forwardRef, useMemo, type ReactNode } from 'react';
import type { ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ARRIVES, GoButton, StepButtons, StepHeading } from '../board/parts';
import type { BoardItem } from '../board/item';
import { Column, useRoom } from '../board/room';
import { AppIcons } from '../board/tray';
import { NowCard } from './setup-progress';

export interface UndoApp { key: string; name: string; icon?: string }

/** An undo puts back what was, so its button has no colour of a new setup. */
export const UndoButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <GoButton ref={ref} {...props} className={cn('bg-foreground text-background hover:bg-foreground/85', className)} />
));
UndoButton.displayName = 'UndoButton';

/** An undo puts back whole folders, also with what an app wrote there later. */
export const ReplacesFiles = () => (
  <p>Undo backs up the current files first, then replaces them. What you changed in them after the setup, such as a profile that you saved in an app, is then only in that backup.</p>
);

/** The apps that leave, or that left. Their names stand below them, or come up at the pointer and with the arrow keys. */
function Apps({ apps, areGone }: { apps: readonly UndoApp[]; areGone: boolean }) {
  const { page, small } = useRoom();
  const items = useMemo(() => apps.map(({ key, name, icon }): BoardItem => ({
    key, name, icon, look: areGone ? 'out' : 'plain', note: '', spoken: areGone ? `${name}, removed` : name,
  })), [apps, areGone]);
  return <div data-tray data-testid="undo-apps" className="mt-4 lg:mt-6"><AppIcons items={items} shown={null} openKey={null} height={Math.max(small ? 116 : 150, Math.min(260, Math.round(page * (small ? 0.24 : 0.32))))} /></div>;
}

/** One thing that goes back or stays, and what happens to it. */
export const UndoLine = ({ text, note }: { text: string; note?: string }) => (
  <div className="break-words"><p className="font-semibold">{text}</p>{note && <p className="text-[13px] text-muted-foreground">{note}</p>}</div>
);

interface UndoPageProps {
  /** A new step moves the focus to its heading. */
  step: string;
  heading: ReactNode;
  sub?: ReactNode;
  /** The apps that leave this computer. */
  apps?: readonly UndoApp[];
  /** They left already. */
  areGone?: boolean;
  busy?: boolean;
  /** What Endstate does now, while the undo runs. */
  now?: string;
  /** What comes back, what stays, and what may stay, one line each. */
  children?: ReactNode;
  buttons?: ReactNode;
}

/** One step of an undo: before it, while it runs and after it. */
export function UndoPage({ step, heading, sub, apps = [], areGone = false, busy, now, children, buttons }: UndoPageProps) {
  return (
    <Column aria-busy={busy}>
      <StepHeading step={step} sub={sub}>{heading}</StepHeading>
      {apps.length > 0 && <Apps apps={apps} areGone={areGone} />}
      {now && <NowCard text={now} />}
      {children && <div className={cn('mx-auto mt-3 max-w-[640px] divide-y divide-border border-y border-border text-[14px] leading-snug empty:hidden lg:mt-5 [&>*]:py-2', ARRIVES)}>{children}</div>}
      {buttons && <StepButtons>{buttons}</StepButtons>}
    </Column>
  );
}
