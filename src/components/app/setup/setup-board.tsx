import { useEffect, useState, type ReactNode } from 'react';
import { GoButton, LowButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Column } from '../board/room';
import { askingRows, countRows, headingOf, isInRun, isLookedFor, isOpen, startLabelOf, uncheckedText, type OtherWork, type SetupRow } from './rows';
import { LeftForYou, lookRows } from './left-for-you';
import type { LookFirst } from './look-first';
import { AppsHeading, SetupApps, useAppsView, type AppsAtWork } from './setup-apps';
import { LowParts, SetupParts, type SetupPartInfo } from './setup-part';
import { Steps } from './setup-progress';
import { SetupTopic } from './setup-topic';

/** What stands on the board while the engine looks or installs. */
export interface BoardWork extends AppsAtWork {
  step: 'looking' | 'working' | 'error';
  title: string;
  sub?: ReactNode;
  /** In the place of the counts and the buttons. */
  below?: ReactNode;
  /** What the engine says, step by step, for a person who asks for it. */
  steps?: ReactNode;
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
  /** What the person must look at in an app before they use the settings that come. */
  looks?: readonly LookFirst[];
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
  /** The switch for the settings of one app, in its card. */
  bringOf?: (row: SetupRow) => { on: boolean; onChange: (on: boolean) => void } | undefined;
  /** To the choices or the licences, one at a time. */
  onWalk: (what: 'replace' | 'licence') => void;
  /** To all choices in one list. */
  onChoices: () => void;
  /** Takes every choice back. Absent while there is none. */
  onRestart?: () => void;
  /** Absent when no run can start. */
  onStart?: () => void;
  /** This run also asks for the one-time setup of a package manager. `onWithout` is the same run without it, and `isPassword` when the page asks for it as the password. */
  oneTime?: { waiting: number; isPassword?: boolean; onWithout?: () => void };
  /** Below the buttons: what the save is. */
  about?: ReactNode;
  /** Leaves the setup when there is nothing to do and nothing to choose. */
  onDone?: () => void;
  /** Another look can answer more. `instead`: no run can start before it. `isExtra`: it only finds what the person installed since, so it is never the way on. */
  again?: { onPress: () => void; instead?: boolean; isExtra?: boolean };
  /** How to leave a list of one count, for the button Back. */
  onTopic?: (leave: (() => void) | null) => void;
}

/** The buttons that lead to the open choices. A licence comes after the replacements. */
export function choicesLeft(rows: readonly SetupRow[]): { replace: number; licences: number; label: string } {
  const replace = askingRows(rows, 'replace').filter(isOpen).length;
  const licences = askingRows(rows, 'licence').filter(isOpen).length;
  return { replace, licences, label: replace > 0 ? `Choose ${replace === 1 ? '1 replacement' : `${replace} replacements`}` : `Go through ${licences === 1 ? '1 licence' : `${licences} licences`}` };
}

/** Everything that a setup does here, before it does anything. */
export function SetupBoard(props: SetupBoardProps) {
  const { work, rows, sub, system, other, parts, looks = [], obstacle, busy = false, children, crowded, onTick, onChoose, onOpenLink, bringOf, onWalk, onChoices, onRestart, onStart, oneTime, onDone, onSelectAll, again, about } = props;
  const apps = useAppsView(rows, props.onTopic);
  const [hasSteps, setHasSteps] = useState(false);
  const isAtWork = !!work;
  // A card that was open before a stop or a run does not come back by itself after it.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once at the start of the work
  useEffect(() => { if (isAtWork && apps.open) apps.set({ open: null }); }, [isAtWork]);
  const { replace, licences, label: choiceLabel } = choicesLeft(rows);
  const { ready, look, unchecked } = countRows(rows);
  const comes = rows.filter(isInRun).length;
  const hasWork = ready > 0 || !!other || rows.some(isLookedFor);
  const isNeeded = !!again && !again.isExtra;
  const isDone = !hasWork && !obstacle && !isNeeded && replace + licences + look === 0 && !!onDone && !oneTime;
  // With nothing to install before the first choice, the choice is the way on, and no button stands here that cannot be pressed.
  const canGo = !again?.instead && (hasWork || !!oneTime || !!obstacle);
  // Sources that do not answer come first. The choices wait behind their count.
  const canChoose = !(isNeeded && unchecked > 0 && canGo);
  const ChoiceButton = canGo || isNeeded ? SideButton : GoButton;
  const AgainButton = canGo || !isNeeded ? SideButton : GoButton;
  // It only finds what the person installed since, so it stands below the ways on.
  const isAside = canGo && !!again?.isExtra;
  const label = startLabelOf(rows, other);
  const without = comes - (oneTime?.waiting ?? 0);
  /** A tick or an answer stays in its place while the engine looks, and takes no press. Turned off, it would lose the focus. */
  const whenIdle = <A extends unknown[]>(run?: (...args: A) => void) => run && ((...args: A) => { if (!busy) run(...args); });

  if (work) {
    const isLow = hasSteps && !!work.steps;
    return (
      <Column top page={work.step} aria-busy={work.step !== 'error'}>
        {/* Without a search below it, the heading stands lower, and the apps stay where they are. */}
        <div className={work.says || isLow ? undefined : 'pt-[34px]'}><StepHeading small={isLow} step={work.step} sub={work.sub}>{work.title}</StepHeading></div>
        {/* The second child here and below, so that it is the same one. */}
        <SetupApps rows={rows} apps={apps} work={isLow ? { ...work, isLow } : work} label="In this setup" />
        {work.below}
        {work.steps && <Steps open={hasSteps} onOpen={setHasSteps}>{work.steps}</Steps>}
      </Column>
    );
  }
  const onCheckAgain = again && whenIdle(again.onPress);
  if (apps.topic) {
    return <SetupTopic apps={apps} topic={apps.topic} rows={rows} system={system} busy={busy} onTick={whenIdle(onTick)} onChoose={whenIdle(onChoose)} onOpenLink={onOpenLink} onCheckAgain={onCheckAgain} bringOf={bringOf} onChoices={onChoices} />;
  }
  return (
    <Column top page="ready" onKeyDown={apps.onKeyDown} aria-busy={busy} tight={crowded && apps.view === 'icons'}>
      <AppsHeading apps={apps} rows={rows} sub={(!busy && uncheckedText(rows)) || sub} system={system} step="ready" crowded={crowded} onTurnOn={onTick && whenIdle((some: SetupRow[]) => onTick(some, true))}>{headingOf(rows, other, !!obstacle)}</AppsHeading>
      <SetupApps rows={rows} apps={apps} label="In this setup" busy={busy} onTick={whenIdle(onTick)} onChoose={whenIdle(onChoose)} onOpenLink={onOpenLink} onCheckAgain={onCheckAgain} bringOf={bringOf} />
      {looks.length > 0 && <LeftForYou title="Left for you after the setup" rows={lookRows(looks)} onOpen={(key) => apps.set({ open: { key, at: 'left' } })} />}
      <SetupParts parts={busy ? parts.map((part) => ({ ...part, busy })) : parts} />
      <StepButtons
        // One row of buttons in a small window, so that the line of the settings stays in sight above them.
        className={crowded ? 'max-lg:[&_[data-row]]:gap-2 max-lg:[&_[data-row]>button]:h-10 max-lg:[&_[data-row]>button]:px-3 max-lg:[&_[data-row]>button]:text-[14px] max-lg:[&>div:first-child]:mb-1.5 max-lg:[&_[data-low]]:mt-0 max-lg:[&_[data-low]]:min-h-7 max-lg:[&_[data-low]_button]:h-7' : undefined}
        above={<>{children}{obstacle && <p role="alert" className="mx-auto max-w-[680px] break-words text-center text-[14px] text-status-warning">{obstacle}</p>}</>}
        low={<>
          {oneTime?.onWithout && <LowButton onClick={oneTime.onWithout} disabled={busy || !!obstacle}>{`${without > 0 ? `Install ${without}` : 'Go on'} without ${oneTime.isPassword ? 'a password' : 'it'}`}</LowButton>}
          {again && isAside && <LowButton onClick={again.onPress} disabled={busy}>Check again</LowButton>}
          <LowParts parts={parts} />
          {about && <div data-stays>{about}</div>}
          {onRestart && <LowButton onClick={onRestart} disabled={busy}>Start the choices again</LowButton>}
        </>}
      >
        {isDone && <GoButton onClick={onDone} disabled={busy}>Done</GoButton>}
        {canGo && <GoButton onClick={onStart} disabled={busy || !onStart || !!obstacle} data-testid="setup-flow-apply">{oneTime ? `Set up and ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label}</GoButton>}
        {again && !isAside && <AgainButton onClick={again.onPress} disabled={busy}>Check again</AgainButton>}
        {/* Nobody could look at these apps. The run can try them, but it is not what the screen leads to. */}
        {!canGo && !again?.instead && comes > 0 && <SideButton onClick={onStart} disabled={busy || !onStart} data-testid="setup-flow-apply">{label}</SideButton>}
        {obstacle && onSelectAll && <SideButton onClick={onSelectAll} disabled={busy}>Select all apps</SideButton>}
        {canChoose && replace + licences > 0 && <ChoiceButton onClick={() => onWalk(replace > 0 ? 'replace' : 'licence')} disabled={busy}>{choiceLabel}</ChoiceButton>}
        {canChoose && replace > 1 && <SideButton onClick={onChoices} disabled={busy}>Let Endstate choose</SideButton>}
        {!canGo && replace + licences === 0 && look > 0 && <ChoiceButton onClick={() => apps.set({ topic: 'look' })} disabled={busy}>{look === 1 ? 'Look at 1 app' : `Look at ${look} apps`}</ChoiceButton>}
      </StepButtons>
    </Column>
  );
}
