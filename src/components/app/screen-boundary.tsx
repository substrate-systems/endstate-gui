import { Component, useRef, type ReactNode } from 'react';
import { useComputerState, type EndedCommand } from '@/lib/computer-state';
import { oneLine } from '@/lib/setup-text';
import { SideButton, StepHeading } from './board/parts';

const WORK = new Map([
  ['apply', 'the setup'], ['revert', 'the undo'], ['rollback', 'the undo'], ['install-updates', 'the update'], ['saves', 'the change to your saves'],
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

/**
 * What a person sees in place of a screen that broke. The line follows what the engine does, so it is true at every
 * moment. `mayLeave` is false when no part of the app is left that knows of the run: a new start could begin a second one.
 */
function Stopped({ onStart, mayLeave }: { onStart: () => void; mayLeave: boolean }) {
  const { underWay, ended, saved } = useComputerState();
  const sawWork = useRef(false);
  if (underWay > 0) sawWork.current = true;
  const last = !saved && ended && (sawWork.current || ended.command !== 'capture') ? `${endText(ended)} ` : '';
  return (
    <div role="alert" data-testid="screen-stopped" className="flex h-full min-h-[70vh] flex-col items-center justify-center gap-6 px-6">
      <StepHeading
        step="stopped"
        sub={(
          <>
            {saved && <>Your save is written: <span className="block [overflow-wrap:anywhere]">{oneLine(saved)}</span>{' '}</>}
            {underWay > 0 ? 'What Endstate had started may still go on. Keep the computer on.' : `${last}Endstate changes nothing on this computer now.`}
          </>
        )}
      >
        This view stopped
      </StepHeading>
      {(mayLeave || underWay === 0) && <SideButton onClick={onStart}>Back to the start</SideButton>}
    </div>
  );
}

interface ScreenBoundaryProps {
  /** Opens the start screen. The broken screen begins again from nothing. Absent around the whole app. */
  onStart?: () => void;
  children: ReactNode;
}

/** Holds one screen, so that a fault in it leaves the window and every other screen as they are. */
export class ScreenBoundary extends Component<ScreenBoundaryProps, { stopped: boolean }> {
  state = { stopped: false };

  static getDerivedStateFromError() {
    return { stopped: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[screen]', error);
  }

  render() {
    if (!this.state.stopped) return this.props.children;
    return <Stopped mayLeave={!!this.props.onStart} onStart={() => { this.props.onStart?.(); this.setState({ stopped: false }); }} />;
  }
}

/** Builds a page inside the boundary around it. An element built outside would break the app itself. */
export const Page = ({ render }: { render: () => ReactNode }) => <>{render()}</>;
