import { useId, type ReactNode } from 'react';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { ARRIVES } from './parts';

interface SwitchBoxProps {
  /** What it does, for example "Bring back the settings of 39 apps". It is the name of the switch. */
  title: string;
  says?: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
  /** The last press is still on its way. The switch keeps the focus. */
  busy?: boolean;
  className?: string;
}

/** One choice for the whole screen, below the apps. The whole box can be pressed. */
export function SwitchBox({ title, says, on, onChange, busy = false, className }: SwitchBoxProps) {
  const id = useId();
  return (
    <label className={cn('mx-auto mt-3 flex w-full max-w-[508px] cursor-pointer items-center gap-3 rounded-[14px] border border-foreground/[0.14] px-4 py-2.5 text-left lg:mt-4', ARRIVES, className)}>
      <span className="min-w-0 flex-1 break-words leading-tight">
        <span id={`${id}-title`} className="block text-[15px]">{title}</span>
        {says && <span id={`${id}-says`} className="block text-[13.5px] text-muted-foreground">{says}</span>}
      </span>
      <Switch
        checked={on}
        aria-labelledby={`${id}-title`}
        aria-describedby={says ? `${id}-says` : undefined}
        aria-disabled={busy || undefined}
        onCheckedChange={(next) => { if (!busy) onChange(next); }}
        className="aria-disabled:opacity-50 data-[state=checked]:bg-tone-solid"
      />
    </label>
  );
}
