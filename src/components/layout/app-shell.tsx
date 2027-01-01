import { useEffect, useRef, type ReactNode } from 'react';
import { History, MonitorCheck } from 'lucide-react';
import { BackButton, HistoryButton, SettingsButton } from '@/components/app/board/flow-bar';

type PageType = 'landing' | 'save' | 'setup' | 'manage' | 'report' | 'settings' | 'auth' | 'backup';

interface AppShellProps {
  children: ReactNode;
  currentPage: PageType;
  onNavigate: (page: PageType) => void;
  /** In the middle of the bar. A page with a large title of its own has none here. */
  pageTitle?: string;
  /** The page is a list in a column. All others use the whole window. */
  isColumn?: boolean;
  /** From the settings and from what they lead to. */
  onBack: () => void;
  /** The history of the page Manage. Absent when there is none to show. */
  history?: { open: boolean; onOpenChange: (open: boolean) => void };
  /** Below the page, on a line of its own, so that it covers nothing. */
  foot?: ReactNode;
}

/** The bar at the top and the page below it. Every bar has the way back at its start, and the history and the settings at its end. */
export function AppShell({ children, currentPage, onNavigate, pageTitle, isColumn, onBack, history, foot }: AppShellProps) {
  const historyButton = useRef<HTMLButtonElement>(null);
  // The way back leads to the button that opened the history.
  const historyOpen = history?.open ?? false;
  const wasOpen = useRef(historyOpen);
  useEffect(() => {
    if (wasOpen.current && !historyOpen) historyButton.current?.focus();
    wasOpen.current = historyOpen;
  }, [historyOpen]);

  // These flows draw their own bar, because their way back depends on the step.
  const ownBar = currentPage === 'save' || currentPage === 'setup';
  const isManage = currentPage === 'manage';
  const title = historyOpen ? 'History' : pageTitle;
  // The page with the saves online has no other heading.
  const Title = currentPage === 'backup' ? 'h1' : 'div';

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      {!ownBar && (
        <header className="relative flex h-14 shrink-0 items-center justify-between border-b border-border bg-panel px-3.5">
          <div>
            {isManage && <BackButton onClick={() => (historyOpen ? history!.onOpenChange(false) : onNavigate('landing'))} data-testid="manage-back" />}
            {!isManage && currentPage !== 'landing' && <BackButton onClick={onBack} data-testid="page-back" />}
          </div>
          {title && (
            <Title className="pointer-events-none absolute inset-x-0 flex items-center justify-center gap-2.5 text-base font-semibold tracking-normal">
              {historyOpen ? <History className="h-[18px] w-[18px] text-muted-foreground" aria-hidden="true" /> : isManage && <MonitorCheck className="h-[18px] w-[18px] text-manage" aria-hidden="true" />}
              {title}
            </Title>
          )}
          <div className="flex items-center gap-1">
            {history && !historyOpen && <HistoryButton ref={historyButton} onClick={() => history.onOpenChange(true)} />}
            {!historyOpen && <SettingsButton onClick={() => onNavigate('settings')} />}
          </div>
        </header>
      )}
      <main className="flex-1 overflow-auto">
        <div className={isColumn ? 'mx-auto max-w-3xl p-6' : 'h-full'}>{children}</div>
      </main>
      {foot}
    </div>
  );
}
