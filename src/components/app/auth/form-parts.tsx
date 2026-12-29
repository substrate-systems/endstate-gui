/** The form of the account: signing in, making an account, a new password. All of them are built from these parts. */

import { useId, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { ARRIVES, GoButton, LowButton, SideButton, StepHeading } from '@/components/app/board/parts';
import { WorkRing } from '@/components/app/board/work-ring';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** Only a service that the engine knows as Endstate Cloud has this name. */
export const SIGN_IN = { 'endstate-cloud': 'Sign in to Endstate Cloud', 'self-hosted': 'Sign in to your self-hosted backup', unknown: 'Sign in to your backup service' } as const;

/** Its title, one line, and the form below them, in the middle of the page. */
export function FormPage({ step, title, sub, children, className }: { step: string; title: string; sub: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-full flex-col items-center justify-center px-6 py-6', className)}>
      <StepHeading step={step} sub={sub}>{title}</StepHeading>
      <div key={step} className={cn('mt-[22px] w-full max-w-[340px]', ARRIVES)}>{children}</div>
    </div>
  );
}

export const FIELD = 'rounded-xl border-foreground/[0.28] bg-panel px-3.5 text-[16px]';

/** What a field is, the field, and what has to be in it. */
export function Labelled({ label, note, children }: { label: string; note?: string; children: (id: string, noteId?: string) => ReactNode }) {
  const id = useId();
  const noteId = note ? `${id}-note` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[14px] font-semibold leading-[1.2]">{label}</label>
      {children(id, noteId)}
      {note && <span id={noteId} className="text-[13px] leading-snug text-muted-foreground">{note}</span>}
    </div>
  );
}

export const Field = ({ label, note, className, ...props }: { label: string; note?: string } & ComponentPropsWithoutRef<typeof Input>) => (
  <Labelled label={label} note={note}>
    {(id, noteId) => <Input id={id} aria-describedby={noteId} className={cn(FIELD, 'h-[46px]', className)} {...props} />}
  </Labelled>
);

/** What is wrong, and what helps. `children` is a button that leads there. */
export const Problem = ({ text, more, children, ...props }: { text: string; more?: string | null; children?: ReactNode; 'data-testid'?: string }) => (
  <div role="alert" className="text-[14px] leading-snug" {...props}>
    <p className="text-status-warning">{text}</p>
    {more && <p className="mt-1 text-muted-foreground">{more}</p>}
    {children}
  </div>
);

/** The one step of the form. While it works, its words stay and the ring turns beside them. */
export const SubmitButton = ({ working, disabled, children }: { working: boolean; disabled?: boolean; children: ReactNode }) => (
  <GoButton type="submit" disabled={disabled || working} aria-busy={working || undefined} className="mt-1.5 h-12 w-full gap-2.5 bg-foreground text-background hover:bg-foreground/90">
    {working && <WorkRing className="border-background/30 border-t-background" />}
    {children}
  </GoButton>
);

export const OtherWay = (props: ComponentPropsWithoutRef<typeof SideButton>) => <SideButton type="button" {...props} className="h-12 w-full" />;
export const QuietWay = (props: ComponentPropsWithoutRef<typeof LowButton>) => <LowButton type="button" {...props} className="mx-auto h-10 text-[15px]" />;

export const FORM = 'flex flex-col gap-3.5';
