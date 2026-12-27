import type { ReactNode } from 'react';
import { ArrowLeft, Command, Settings, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface FlowBarProps {
  title: string;
  icon: LucideIcon;
  /** Absent while a step runs that the person must not leave. */
  onBack?: () => void;
  backTestId: string;
  /** Settings and the command palette, from the app around the flow. */
  tools?: ReactNode;
}

/** The bar of a flow: the way back, its name, and the tools of the app. */
export function FlowBar({ title, icon: Icon, onBack, backTestId, tools }: FlowBarProps) {
  return (
    <header className="relative flex h-16 shrink-0 items-center justify-between border-b border-border bg-panel px-6">
      <div>
        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack} className="-ml-3 gap-2" data-testid={backTestId}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </Button>
        )}
      </div>
      <h2 className="pointer-events-none absolute inset-x-0 flex items-center justify-center gap-2.5 font-semibold">
        <Icon className="h-[18px] w-[18px] text-tone" aria-hidden="true" />
        {title}
      </h2>
      <div className="flex items-center gap-2">{tools}</div>
    </header>
  );
}

/** The tools that every page of the app has. */
export function FlowTools({ onOpenSettings, onOpenCommandPalette }: { onOpenSettings: () => void; onOpenCommandPalette: () => void }) {
  return (
    <>
      <Button variant="ghost" size="sm" onClick={onOpenSettings} aria-label="Settings" title="Settings"><Settings className="h-4 w-4" aria-hidden="true" /></Button>
      <Button variant="ghost" size="sm" onClick={onOpenCommandPalette} aria-label="Command palette" title="Command palette (Ctrl+K)"><Command className="h-4 w-4" aria-hidden="true" /></Button>
    </>
  );
}
