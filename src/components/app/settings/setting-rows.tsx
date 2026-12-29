import { forwardRef, useId, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { WorkingButton } from '@/components/app/board/parts';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

/** The rows that belong together, with their name above them. */
export function SettingBox({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mx-1 mb-2 mt-5 text-[15px] font-semibold leading-[1.3]">{title}</h2>
      <div className="rounded-2xl border border-foreground/[0.14] bg-panel px-[18px] [&>*+*]:border-t [&>*+*]:border-foreground/10">{children}</div>
    </section>
  );
}

interface RowProps {
  title: ReactNode;
  /** One line about it: what it is now, and not how it works. */
  says?: ReactNode;
  /** Something is wrong, or waits for the person. The words say it too. */
  warns?: boolean;
  /** What the person can do about it, at the end of the row. */
  children?: ReactNode;
}

const ROW = 'flex min-h-16 items-center gap-4 py-2.5 text-[15px]';

function Words({ id, title, says, warns }: Pick<RowProps, 'title' | 'says' | 'warns'> & { id?: string }) {
  return (
    <span className="min-w-0 flex-1 leading-[1.25] [overflow-wrap:anywhere]">
      <span id={id && `${id}-title`} className="block">{title}</span>
      {says && <span id={id && `${id}-says`} className={cn('block text-[13.5px]', warns ? 'text-status-warning' : 'text-muted-foreground')}>{says}</span>}
    </span>
  );
}

export function SettingRow({ title, says, warns, children }: RowProps) {
  return <div className={ROW}><Words title={title} says={says} warns={warns} />{children}</div>;
}

interface SwitchRowProps extends Omit<RowProps, 'title'> {
  /** The name of the switch. */
  title: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}

/** `children` stand before the switch. */
export function SwitchRow({ title, says, warns, on, onChange, disabled, children }: SwitchRowProps) {
  const id = useId();
  return (
    <div className={ROW}>
      <label htmlFor={id} className={cn('flex min-w-0 flex-1', !disabled && 'cursor-pointer')}><Words id={id} title={title} says={says} warns={warns} /></label>
      {children}
      <Switch id={id} aria-labelledby={`${id}-title`} aria-describedby={says ? `${id}-says` : undefined} checked={on} disabled={disabled} onCheckedChange={onChange} className="data-[state=checked]:bg-manage-solid" />
    </div>
  );
}

/** The button of a row. */
export const RowButton = forwardRef<HTMLButtonElement, Partial<ComponentPropsWithoutRef<typeof WorkingButton>>>(({ working = false, ...props }, ref) => (
  <WorkingButton ref={ref} working={working} {...props} />
));
RowButton.displayName = 'RowButton';
