import { forwardRef, useMemo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import type { ButtonProps } from '@/components/ui/button';
import { settingsCount } from '@/lib/run-undo';
import type { RevertResultItem } from '@/types';
import { plainPaths } from '@/lib/undo-refusal';
import { cn } from '@/lib/utils';
import { ARRIVES, GoButton, StepButtons, StepHeading } from '../board/parts';
import type { BoardItem } from '../board/item';
import { Column, NarrowTray, useRoom } from '../board/room';
import { AppIcons } from '../board/tray';
import { NowCard } from './setup-progress';

export interface UndoApp {
  key: string;
  name: string;
  icon?: string;
  /** The undo could not remove it. */
  stays?: boolean;
}

/** An undo puts back what was, so its button has no colour of a new setup. */
export const UndoButton = forwardRef<HTMLButtonElement, ButtonProps>(({ className, ...props }, ref) => (
  <GoButton ref={ref} {...props} className={cn('bg-foreground text-background hover:bg-foreground/85', className)} />
));
UndoButton.displayName = 'UndoButton';

/** A longer name of a save takes a line of its own, and a title in a smaller size. */
export const isLongName = (save?: string | null): boolean => (save?.length ?? 0) > 28;

/** The title before an undo. The name of the save goes to the next line as a whole when both do not fit in one. */
export const UndoQuestion = ({ what, save }: { what: string; save?: string | null }) => (
  <>Undo {what}{save ? <> from <span className="inline-block max-w-full">{save}?</span></> : '?'}</>
);

/** The apps of an undo. Their names stand below them, or come up at the pointer and with the arrow keys. */
function Apps({ apps, areGone, busy }: { apps: readonly UndoApp[]; areGone: boolean; busy?: boolean }) {
  const { page, small, height: left } = useRoom();
  const items = useMemo(() => apps.map(({ key, name, icon, stays }): BoardItem => ({
    key, name, icon, note: '',
    look: stays ? 'bad' : areGone ? 'gone' : busy ? 'wait' : 'plain', spoken: stays ? `${name}, still here` : areGone ? `${name}, removed` : name,
  })), [apps, areGone, busy]);
  // What the undo does stands below them, so they take no more than the page has left. They keep this size until it is over.
  // Only a small window gives them more once it began, because fewer lines stand below them then.
  const share = !small ? 0.27 : busy || areGone ? 0.42 : 0.24;
  const height = Math.min(left, Math.max(small ? 116 : 150, Math.min(260, Math.round(page * share))));
  return <div data-tray data-testid="undo-apps" className="mt-4 lg:mt-6"><NarrowTray width={700}><AppIcons items={items} shown={null} openKey={null} height={height} /></NarrowTray></div>;
}

/** One thing that goes back or stays, and what happens to it. */
export const UndoLine = ({ text, note, children }: { text: string; note?: string; children?: ReactNode }) => (
  <div className="break-words"><p className="text-[15px] font-semibold">{text}</p>{note && <p className="text-[13px] text-muted-foreground">{note}</p>}{children}</div>
);

/** The settings that go back, with the files and entries that they are in. An undo puts back whole folders, also with what an app wrote there later. */
export const SettingsGoBack = ({ items, children }: { items: readonly RevertResultItem[]; children?: ReactNode }) => (
  <UndoLine text={settingsCount(items)} note={`${items.length === 1 && !items[0].app ? 'Goes back to how it was' : 'Go back to how they were'} before the setup. What you changed since is then only in a backup`}>
    <details className="mt-0.5 text-[13px] text-muted-foreground">
      <summary className="w-fit cursor-pointer rounded-md font-medium text-foreground/85 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Show the files</summary>
      <ul aria-label="Settings that go back" className="mt-1 max-h-48 space-y-1 overflow-y-auto">
        {items.map(({ targetPath: path }, index) => <li key={`${path}-${index}`} className="[overflow-wrap:anywhere]">{plainPaths(path)}</li>)}
      </ul>
      <p className="mt-1.5">Undo backs up the current files first, then replaces them. What you changed in them after the setup, such as a profile that you saved in an app, is then only in that backup.</p>
      {children}
    </details>
  </UndoLine>
);

interface UndoPageProps {
  /** A new step moves the focus to its heading. */
  step: string;
  heading: ReactNode;
  /** The heading has a long name in it. */
  isLong?: boolean;
  sub?: ReactNode;
  /** The apps that leave this computer, or whose settings go back. */
  apps?: readonly UndoApp[];
  /** They left already, but for those that stay. */
  areGone?: boolean;
  busy?: boolean;
  /** What Endstate does now, while the undo runs. */
  now?: { name?: string; text: string };
  /** What comes back, what stays, and what may stay, one line each. */
  children?: ReactNode;
  buttons?: ReactNode;
}

/** One step of an undo: before it, while it runs and after it. */
export function UndoPage({ step, heading, isLong, sub, apps = [], areGone = false, busy, now, children, buttons }: UndoPageProps) {
  return (
    <Column opens={step} apps={apps.length} aria-busy={busy}>
      <StepHeading step={step} sub={sub} question={isLong}>{heading}</StepHeading>
      {apps.length > 0 && <Apps apps={apps} areGone={areGone} busy={busy} />}
      {now && <NowCard {...now} picture={<span className="tone-save flex h-full w-full items-center justify-center rounded-xl bg-tone/25"><RotateCcw className="h-[22px] w-[22px]" aria-hidden="true" /></span>} />}
      {children && <div className={cn('mx-auto mt-3 max-w-[600px] divide-y divide-border border-y border-border text-[14px] leading-snug empty:hidden lg:mt-[18px] [&>*]:py-2', ARRIVES)}>{children}</div>}
      {buttons && <StepButtons>{buttons}</StepButtons>}
    </Column>
  );
}
