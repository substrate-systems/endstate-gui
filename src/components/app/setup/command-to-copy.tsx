import { CopyButton } from '@/components/app/copy-button';
import { cn } from '@/lib/utils';

/** A line for a terminal, in full, with a button that copies exactly this line. */
export function CommandToCopy({ command, className, tabIndex }: { command: string; className?: string; tabIndex?: number }) {
  return (
    <span className={cn('my-1 flex flex-wrap items-center gap-x-2 text-foreground', className)}>
      <code className="break-all font-mono text-[13px] font-normal">{command}</code>
      <CopyButton tabIndex={tabIndex} read={() => command}>Copy command</CopyButton>
    </span>
  );
}
