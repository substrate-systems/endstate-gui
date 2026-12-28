import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { GoButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Column } from '../board/room';
import { appCount, askingRows, countRows, headingOf, isInRun, isLookedFor, isOpen, startLabelOf, type OtherWork, type SetupRow } from './rows';
import { AppsHeading, SetupApps, useAppsView, type AppsAtWork } from './setup-apps';
import { SetupParts, type SetupPartInfo } from './setup-part';

/** What stands on the board while the engine looks or installs. */
export interface BoardWork extends AppsAtWork {
  step: 'looking' | 'working';
  title: string;
  sub?: ReactNode;
  /** In the place of the counts and the buttons. */
  below?: ReactNode;
}

export interface SetupBoardProps {
  work?: BoardWork;
  rows: SetupRow[];
  /** Where the setup comes from, and what the run asks of the person. */
  sub: ReactNode;
  /** The name of the system here. */
  system: string;
  /** What the run does besides apps. */
  other?: OtherWork;
  parts: readonly SetupPartInfo[];
  /** Why no run can start with these choices. */
  obstacle?: string;
  /** Ticks every app. `obstacle` asks for it. */
  onSelectAll?: () => void;
  /** The engine looks again after a choice. The apps stay on screen, and no run starts. */
  busy?: boolean;
  /** Beside the buttons: warnings, and what the run asks of the person. */
  children?: ReactNode;
  /** `children` take so much room that a small window has none left for the settings. */
  crowded?: boolean;
  onTick?: (rows: SetupRow[], on: boolean) => void;
  onChoose?: (row: SetupRow, id: string) => void;
  onOpenLink?: (link: string) => void;
  /** To the choices or the licences, one at a time. */
  onWalk: (what: 'replace' | 'licence') => void;
  /** To all choices in one list. */
  onChoices: () => void;
  /** Absent when no run can start. */
  onStart?: () => void;
  /** This run also asks for the one-time setup of a package manager. `onWithout` is the same run without it. */
  oneTime?: { waiting: number; onWithout?: () => void };
  /** Below the buttons: what the save is. */
  about?: ReactNode;
  /** Leaves the setup when there is nothing to do and nothing to choose. */
  onDone?: () => void;
  /** Another look can answer more. `instead`: no run can start before it. `isExtra`: it only finds what the person installed since, so it is never the way on. */
  again?: { onPress: () => void; instead?: boolean; isExtra?: boolean };
}

/** Everything that a setup does here, before it does anything. */
export function SetupBoard(props: SetupBoardProps) {
  const { work, rows, sub, system, other, parts, obstacle, busy = false, children, crowded, onTick, onChoose, onOpenLink, onWalk, onChoices, onStart, oneTime, onDone, onSelectAll, again, about } = props;
  const apps = useAppsView(rows);
  const replace = askingRows(rows, 'replace').filter(isOpen).length;
  const licences = askingRows(rows, 'licence').filter(isOpen).length;
  const { ready, look } = countRows(rows);
  const comes = rows.filter(isInRun).length;
  const hasWork = ready > 0 || !!other || rows.some(isLookedFor);
  const isNeeded = !!again && !again.isExtra;
  const isDone = !hasWork && !obstacle && !isNeeded && replace + licences + look === 0 && !!onDone && !oneTime;
  // With nothing to install before the first choice, the choice is the way on, and no button stands here that cannot be pressed.
  const canGo = !again?.instead && (hasWork || !!oneTime || !!obstacle);
  const ChoiceButton = canGo || isNeeded ? SideButton : GoButton;
  const AgainButton = canGo || !isNeeded ? SideButton : GoButton;
  const label = startLabelOf(rows, other);
  const without = comes - (oneTime?.waiting ?? 0);
  /** A tick or an answer stays in its place while the engine looks, and takes no press. Turned off, it would lose the focus. */
  const whenIdle = <A extends unknown[]>(run?: (...args: A) => void) => run && ((...args: A) => { if (!busy) run(...args); });

  if (work) {
    return (
      <Column top aria-busy="true">
        {/* Without a search below it, the heading stands lower, and the apps stay where they are. */}
        <div className={work.says ? undefined : 'pt-[34px]'}><StepHeading step={work.step} sub={work.sub}>{work.title}</StepHeading></div>
        {/* The second child here and below, so that it is the same one. */}
        <SetupApps rows={rows} apps={apps} work={work} label="In this setup" />
        {work.below}
      </Column>
    );
  }
  return (
    <Column top onKeyDown={apps.onKeyDown} aria-busy={busy} tight={crowded && apps.view === 'icons'}>
      <AppsHeading apps={apps} rows={rows} sub={sub} system={system} step="ready" crowded={crowded}>{headingOf(rows, other, !!obstacle)}</AppsHeading>
      <SetupApps rows={rows} apps={apps} label="In this setup" busy={busy} onTick={whenIdle(onTick)} onChoose={whenIdle(onChoose)} onOpenLink={onOpenLink} />
      <SetupParts parts={busy ? parts.map((part) => ({ ...part, busy })) : parts} />
      <StepButtons
        // One row of buttons in a small window, so that the line of the settings stays in sight above them.
        className={crowded ? 'max-lg:[&_[data-row]]:gap-2 max-lg:[&_[data-row]>button]:h-10 max-lg:[&_[data-row]>button]:px-3 max-lg:[&_[data-row]>button]:text-[14px]' : undefined}
        above={<>{children}{obstacle && <p role="alert" className="mx-auto max-w-[680px] break-words text-center text-[14px] text-status-warning">{obstacle}</p>}</>}
      >
        {isDone && <GoButton onClick={onDone} disabled={busy}>Done</GoButton>}
        {canGo && <GoButton onClick={onStart} disabled={busy || !onStart || !!obstacle} data-testid="setup-flow-apply">{oneTime ? `Set up and ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label}</GoButton>}
        {again && <AgainButton onClick={again.onPress} disabled={busy}>{rows.some(({ checksAgain }) => checksAgain) ? 'Check again' : 'Look again'}</AgainButton>}
        {/* Nobody could look at these apps. The run can try them, but it is not what the screen leads to. */}
        {!canGo && !again?.instead && comes > 0 && <SideButton onClick={onStart} disabled={busy || !onStart} data-testid="setup-flow-apply">{label}</SideButton>}
        {obstacle && onSelectAll && <SideButton onClick={onSelectAll} disabled={busy}>Select all apps</SideButton>}
        {oneTime?.onWithout && <SideButton onClick={oneTime.onWithout} disabled={busy || !!obstacle}>{without > 0 ? `Install ${without} without it` : 'Go on without it'}</SideButton>}
        {replace > 0 && <ChoiceButton onClick={() => onWalk('replace')} disabled={busy}>Choose for {appCount(replace)}</ChoiceButton>}
        {replace > 1 && <Button variant="ghost" className="rounded-full" onClick={onChoices} disabled={busy}>See them in one list</Button>}
        {replace === 0 && licences > 0 && <ChoiceButton onClick={() => onWalk('licence')} disabled={busy}>{licences === 1 ? 'Look at 1 licence' : `Look at ${licences} licences`}</ChoiceButton>}
        {!canGo && replace + licences === 0 && look > 0 && <ChoiceButton onClick={() => apps.set({ filter: 'look', view: 'list' })} disabled={busy}>{look === 1 ? 'Look at 1 app' : `Look at ${look} apps`}</ChoiceButton>}
        {about && <div className="flex justify-center lg:basis-full">{about}</div>}
      </StepButtons>
    </Column>
  );
}
