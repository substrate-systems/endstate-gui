import { forwardRef, type ReactNode } from 'react';
import { ArrowLeft, History, Settings, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface FlowBarProps {
  title: string;
  icon: LucideIcon;
  /** Absent while a step runs that the person must not leave. */
  onBack?: () => void;
  backTestId: string;
  /** Settings, from the app around the flow. Nothing leads away while something runs that has to be watched. */
  tools?: ReactNode;
  /** To what changed on this computer. It is there whenever the person can go back. */
  onHistory?: () => void;
}

/** The bar of a flow: the way back, its name, and the tools of the app. */
export function FlowBar({ title, icon: Icon, onBack, backTestId, tools, onHistory }: FlowBarProps) {
  return (
    <header className="relative flex h-14 shrink-0 items-center justify-between border-b border-border bg-panel px-3.5">
      <div>
        {onBack && <BackButton onClick={onBack} data-testid={backTestId} />}
      </div>
      <h2 className="pointer-events-none absolute inset-x-0 flex items-center justify-center gap-2.5 font-semibold">
        <Icon className="h-[18px] w-[18px] text-tone" aria-hidden="true" />
        {title}
      </h2>
      <div className="flex items-center gap-1">{onBack && onHistory && <HistoryButton onClick={onHistory} />}{onBack && tools}</div>
    </header>
  );
}

const BAR_BUTTON = 'h-10 gap-[7px] px-3 text-[15px] text-foreground/85 hover:bg-secondary hover:text-foreground';

export const BackButton = (props: { onClick: () => void; 'data-testid'?: string }) => (
  <Button variant="ghost" className={BAR_BUTTON} {...props}>
    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
    Back
  </Button>
);

/** Beside the gear, which is at the end of the bar. Both have the same place on every screen. */
export const HistoryButton = forwardRef<HTMLButtonElement, { onClick: () => void }>(({ onClick }, ref) => (
  <Button ref={ref} variant="ghost" onClick={onClick} className={BAR_BUTTON} data-testid="open-history">
    <History className="h-4 w-4" aria-hidden="true" />
    History
  </Button>
));
HistoryButton.displayName = 'HistoryButton';

/** The way to the settings of Endstate. The command palette has the same and more, and opens with Ctrl+K. */
export const SettingsButton = ({ onClick }: { onClick: () => void }) => (
  <Button variant="ghost" onClick={onClick} className={cn(BAR_BUTTON, 'w-10 px-0')} aria-label="Settings" title="Settings"><Settings className="h-[18px] w-[18px]" aria-hidden="true" /></Button>
);
