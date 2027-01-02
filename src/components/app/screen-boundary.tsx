import { Component, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { useComputerState, type EndedCommand } from '@/lib/computer-state';
import { oneLine } from '@/lib/setup-text';
import { copyText } from '@/lib/clipboard';
import { cn } from '@/lib/utils';
import { GoButton, SideButton, StepHeading } from './board/parts';

const WORK = new Map([
  ['apply', 'the setup'], ['revert', 'the undo'], ['rollback', 'the undo'], ['install-updates', 'the update'], ['saves', 'the change to your saves'], ['extract-settings', 'the folder with settings'],
]);
const NEXT = new Map([
  ['apply', 'Open the same setup again to see what is here now.'],
  ['install-updates', 'Look for updates again to see what is left.'],
]);

/** Names how the work ended that the broken screen would have shown. */
function endText({ command, how }: EndedCommand): string {
  // A look for the apps and the file of a save both begin with this command.
  if (command === 'capture') return 'If you had pressed Save, look for the file in your folder.';
  const work = WORK.get(command) ?? 'what Endstate had started';
  const begin = work[0].toUpperCase() + work.slice(1);
  const said = how === 'done' ? `${begin} finished.`
    : how === 'part' ? `${begin} ended, but not all of it worked.`
      : how === 'failed' ? `${begin} did not finish.`
        : `Endstate does not know how ${work} ended.`;
  return [said, NEXT.get(command)].filter(Boolean).join(' ');
}

/** The fault as the app knows it. A person can send it, and nothing of it is on the screen. */
interface Fault {
  error: unknown;
  /** The parts of the screen around the fault. */
  where?: string | null;
}

const faultText = ({ error, where }: Fault) => [
  `Endstate ${__APP_VERSION__}`,
  error instanceof Error ? error.stack ?? String(error) : String(error),
  where?.trim(),
].filter(Boolean).join('\n');

/**
 * What a person sees in place of a screen that broke. The line follows what the engine does, so it is true at every
 * moment. `mayLeave` is false when no part of the app is left that knows of the run: a new start could begin a second one.
 */
function Stopped({ fault, onStart, mayLeave, bar, tone }: { fault: Fault; onStart: () => void; mayLeave: boolean } & Pick<ScreenBoundaryProps, 'bar' | 'tone'>) {
  const { underWay, ended, saved } = useComputerState();
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const sawWork = useRef(false);
  if (underWay > 0) sawWork.current = true;
  const last = !saved && ended && (sawWork.current || ended.command !== 'capture') ? `${endText(ended)} ` : '';
  const leave = mayLeave || underWay === 0 ? onStart : undefined;
  return (
    <div className={cn('flex h-full min-h-[70vh] flex-col', tone ?? 'tone-history')}>
      {bar?.(leave)}
      <div role="alert" data-testid="screen-stopped" className="flex flex-1 flex-col items-center justify-center px-6 py-6">
        <StepHeading
          step="stopped"
          sub={(
            <>
              {saved && <>Your save is written: <span className="block [overflow-wrap:anywhere]">{oneLine(saved)}</span>{' '}</>}
              {mayLeave && !saved && !last && 'The rest of Endstate works. '}
              <span>{underWay > 0 ? 'What Endstate had started may still go on. Keep the computer on.' : `${last}Endstate changes nothing on this computer now.`}</span>
            </>
          )}
        >
          This screen stopped working
        </StepHeading>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          {leave && <GoButton onClick={leave} className={cn(!tone && 'bg-foreground text-background hover:bg-foreground/90')}>Back to the start</GoButton>}
          <SideButton onClick={() => void copyText(faultText(fault)).then(() => setCopied('yes'), () => setCopied('no'))}>
            <span role="status">{copied === 'yes' ? 'Copied' : copied === 'no' ? 'It could not be copied' : 'Copy what happened'}</span>
          </SideButton>
        </div>
      </div>
    </div>
  );
}

interface ScreenBoundaryProps {
  /** Opens the start screen. The broken screen begins again from nothing. Absent around the whole app. */
  onStart?: () => void;
  /** The bar at the top, for a screen that draws its own. It gets the way back, or nothing while the person must stay. */
  bar?: (leave?: () => void) => ReactNode;
  /** The colour of the flow. */
  tone?: string;
  children: ReactNode;
}

/** Holds one screen, so that a fault in it leaves the window and every other screen as they are. */
export class ScreenBoundary extends Component<ScreenBoundaryProps, { fault: Fault | null }> {
  state: { fault: Fault | null } = { fault: null };

  static getDerivedStateFromError(error: unknown) {
    return { fault: { error } };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[screen]', error);
    this.setState({ fault: { error, where: info.componentStack } });
  }

  render() {
    const { fault } = this.state;
    const { onStart, bar, tone, children } = this.props;
    if (!fault) return children;
    return <Stopped fault={fault} mayLeave={!!onStart} bar={bar} tone={tone} onStart={() => { onStart?.(); this.setState({ fault: null }); }} />;
  }
}

/** Builds a page inside the boundary around it. An element built outside would break the app itself. */
export const Page = ({ render }: { render: () => ReactNode }) => <>{render()}</>;
