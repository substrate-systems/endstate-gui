import { forwardRef, type ReactNode } from 'react';
import { Pill, type PillProps } from '@/components/ui/pill';
import { cn } from '@/lib/utils';

export interface Fact {
  text: ReactNode;
  /** Something failed, was cut off, or needs the person. The words say it too, never the colour alone. */
  warns?: boolean;
  /** One small button about this fact, for example "See them". */
  act?: { label: string; onPress: () => void };
}

/** The small button at the end of the line. */
export const FactButton = forwardRef<HTMLButtonElement, PillProps>(({ className, ...props }, ref) => (
  <Pill ref={ref} {...props} className={cn('ml-1.5 whitespace-nowrap border-tone/60 bg-tone/[0.16] px-3 py-1 text-[14px] font-semibold leading-[17px] text-foreground hover:bg-tone/[0.32]', className)} />
));
FactButton.displayName = 'FactButton';

/**
 * One fact about the whole screen. It stands in the line below the title, as `sub` of a `StepHeading`, and in a line of
 * its own on the start screen. A page has one of it, and it holds the most important fact.
 */
export function FactLine({ text, warns = false, act }: Fact) {
  return (
    <>
      <span className={cn(warns && 'text-status-warning')}>{text}</span>
      {act && <>{' '}<FactButton onClick={act.onPress}>{act.label}</FactButton></>}
    </>
  );
}
