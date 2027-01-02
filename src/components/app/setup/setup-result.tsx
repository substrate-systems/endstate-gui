import { useMemo, type ReactNode } from 'react';
import { withoutStop } from '@/lib/setup-text';
import { GoButton, LowButton, SideButton, StepButtons, WorkingButton } from '../board/parts';
import { Column, useRoom } from '../board/room';
import { appKey, LeftForYou, leftRows, lookRows, MoreLeft, NOTHING_TRIED, type TryAgain, type TryState } from './left-for-you';
import type { LookFirst } from './look-first';
import { SYSTEM_NAMES } from '@/lib/host-os';
import { appCount, askingRows, asResult, countRows, isOpen, LEFT, missedText, resultHeadingOf, type SetupRow } from './rows';
import { AppsHeading, SetupApps, useAppsView } from './setup-apps';
import { choicesLeft } from './setup-board';
import { SetupTopic } from './setup-topic';
import type { AdditionGroup } from '@/lib/additions';
import type { SettingsRowLeft } from './settings-left';
import type { WayBack } from './way-back';

interface SetupResultProps {
  rows: SetupRow[];
  /** The settings that are not in, one row each. */
  settings?: readonly SettingsRowLeft[];
  /** The extensions and tools that are not in, one row for each reason. */
  additions?: readonly AdditionGroup[];
  /** What the person must look at in an app before they use its settings. */
  looks?: readonly LookFirst[];
  /** The name of the system here. */
  system: string;
  /** Instead of the count of apps, when that would not say how the run ended. */
  heading?: string;
  /** What did not go as asked, besides the apps. Empty when the heading says it. */
  trouble?: string;
  /** What happened with the settings and the files of the setup itself, and what was left as it is. */
  children?: ReactNode;
  tries?: TryState;
  /** The same again, for one row that is left or for some. */
  onTryAgain?: (what: TryAgain) => void;
  /** To the choices that are left. */
  onChooseMore?: (what: 'replace' | 'licence' | 'list') => void;
  /** Absent when there is nothing to undo here. */
  onUndo?: () => void;
  /** What the undo is called, and what it leaves or where another way back is. */
  wayBack?: WayBack;
  onOpenLink?: (link: string) => void;
  onDone: () => void;
  /** Leave it open for later. */
  onLater?: () => void;
  /** How to leave the list of one count, for the button Back. */
  onTopic?: (leave: (() => void) | null) => void;
  /** Endstate works on something else, so nothing new can start. */
  blocked?: boolean;
  /** Another quiet button, and what it found. */
  extra?: ReactNode;
  checked?: ReactNode;
  /** The one-time setup that somebody can try again. It is the first thing that is left. */
  lead?: ReactNode;
  /** The readable copy of a save with a password. It stands below the apps in every result. */
  copy?: ReactNode;
  /** What is left before all of it can come, right above the buttons. */
  above?: ReactNode;
  /** What no setup brings, in a few words. It stands in one line with the way back. */
  reminder?: ReactNode;
  /** `above` takes so much room that a small window has none left for the settings. */
  crowded?: boolean;
}

/** For a part of the page that depends on how much room it has. */
const InRoom = ({ children }: { children: (room: ReturnType<typeof useRoom>) => ReactNode }) => <>{children(useRoom())}</>;

/** One state for each app after a run, what is left for the person, and the undo of the whole setup. */
export function SetupResult({ rows: before, settings = [], additions = [], looks = [], system, heading, trouble, children, tries = NOTHING_TRIED, onTryAgain, onChooseMore, onUndo, wayBack = {}, onOpenLink, onDone, onLater = onDone, onTopic, blocked, extra, checked, lead, copy, above, reminder, crowded: isFull }: SetupResultProps) {
  // The row of the copy takes the room of a second row. Without this the page would scroll past its title.
  const crowded = isFull || !!copy;
  const rows = useMemo(() => asResult(before), [before]);
  const apps = useAppsView(rows, onTopic);
  const first = lookRows(looks);
  const left = [...first, ...leftRows(rows, settings, additions)];
  const { replace, licences, label } = choicesLeft(rows);
  const waiting = replace + licences;
  const atWork = useMemo(() => new Set(rows.filter(({ key }) => tries.working.has(appKey(key))).map(({ key }) => key)), [rows, tries]);
  const mustSee = left.filter(({ warns }) => warns).length;
  const asked = new Set([...askingRows(rows).filter(isOpen), ...left.flatMap(({ row }) => row ?? [])].map(({ key }) => key));
  const others = rows.filter(({ key, group }) => LEFT.has(group) && !asked.has(key)).length;
  const { absent, setup, restart } = countRows(rows);
  // Settings that only wait for a start of their app are no loss.
  const lost = settings.filter(({ warns }) => warns);
  const marked = useMemo(() => new Set(settings.flatMap(({ app, warns }) => (app && warns ? [app.key] : []))), [settings]);
  /** Said only when nothing is open. */
  const end = others > 0 ? `${others === 1 ? '1 other is' : `${others} others are`} left for you`
    : absent > 0 ? `${appCount(absent)} did not come` : 'The setup did all that you asked';
  const missed = !trouble && [waiting === 0 && missedText(rows), lost.length > 0 && 'Some settings did not come back'].filter(Boolean).join('. ');
  const toDo = left.filter(({ isFact }) => !isFact).length;
  const says = [
    trouble || missed,
    restart > 0 && `Restart the computer to finish ${appCount(restart)}`,
    // Only a choice is for the person to make here. The apps that wait for the one-time setup are more than those.
    waiting > 0 && (setup > 0 ? `${waiting === 1 ? '1 waits' : `${waiting} wait`} for your choice, and ${setup} for the one-time setup` : `The other ${waiting === 1 ? 'one waits' : `${waiting} wait`} here until you choose`),
  ].filter(Boolean);
  // The box of the one-time setup stands at the buttons. The apps that wait for it are the largest part of what is open.
  const sub = trouble === '' && mustSee === 0 ? ''
    : says.length > 0 ? withoutStop([...says, ...(says.length === 1 && restart > 0 && system === SYSTEM_NAMES.windows ? ['Choose Restart, not Shut down'] : [])].join('. '))
      : toDo > 0 ? `${toDo === 1 ? '1 thing is' : `${toDo} things are`} left for you`
        : setup > 0 ? `${setup === 1 ? '1 other needs' : `${setup} others need`} the one-time setup first` : end;
  // A small window has room for one row beside the settings and the buttons.
  // What can do harm when nobody reads it is always in sight, and never behind a button.
  const inSight = ({ small, close }: ReturnType<typeof useRoom>) => Math.max(first.length, small || close || crowded || lead ? 1 : 2);
  const again = left.flatMap(({ press, row }) => (press?.label === 'Try again' && (apps.topic === 'left' || row?.group === apps.topic) ? [press.what] : []));
  const openCard = (key: string) => apps.set({ open: { key, at: 'left' } });
  /** So many apps in a small window push the first of these rows below the buttons. It then stands with them. */
  const isAtButtons = ({ small, close }: ReturnType<typeof useRoom>) => !!lead && small && !!close;
  const list = (whole: boolean, some = left, isWithLead = !whole) => <LeftForYou whole={whole} lead={isWithLead && lead} rows={some} tries={tries} blocked={blocked} onTryAgain={onTryAgain} onOpen={openCard} />;

  if (apps.topic) {
    return (
      <SetupTopic
        apps={apps} topic={apps.topic} rows={rows} system={system} busy={blocked} onOpenLink={onOpenLink}
        onCheckAgain={onTryAgain && ((row) => onTryAgain({ apps: [row] }))}
        leftCount={left.length}
        left={left.length === 0 ? <p className="rounded-[20px] border-2 border-tone/30 px-5 py-8 text-center text-[14px] text-muted-foreground">Nothing is left for you</p> : list(true)}
        besides={again.length > 1 && onTryAgain && (
          <WorkingButton big working={tries.working.size > 1} disabled={blocked} onClick={() => onTryAgain({ apps: again.flatMap((what) => what.apps ?? []), modules: again.flatMap((what) => what.modules ?? []) })}>Try all again</WorkingButton>
        )}
      />
    );
  }
  return (
    <Column tight apps={rows.length} asList={apps.view === 'list'} onKeyDown={apps.onKeyDown} data-testid="setup-result">
      <AppsHeading apps={apps} rows={rows} sub={sub} system={system} step="result" crowded={crowded}>{heading ?? resultHeadingOf(rows)}</AppsHeading>
      <SetupApps rows={rows} apps={apps} atWork={atWork} marked={marked} label="The result" onOpenLink={onOpenLink} />
      {apps.view === 'icons' ? (left.length > 0 || lead) && <InRoom>{(room) => list(false, left.slice(0, inSight(room)), !isAtButtons(room))}</InRoom>
        : (first.length > 0 || lead) && <InRoom>{(room) => list(false, first, !isAtButtons(room))}</InRoom>}
      {copy}
      {apps.view === 'icons' && children}
      {checked}
      <StepButtons
        above={<>{lead && <InRoom>{(room) => isAtButtons(room) && <div className="mx-auto max-w-[760px]">{lead}</div>}</InRoom>}{above}{wayBack.text && (
          <p className="text-balance break-words text-center text-[13px] text-muted-foreground">
            <span data-testid="way-back">{wayBack.text}</span>
          </p>
        )}</>}
        low={<>
          <InRoom>{(room) => <MoreLeft rows={left.slice(inSight(room))} tries={tries} blocked={blocked} onTryAgain={onTryAgain} onOpen={openCard} />}</InRoom>
          {extra}
          {onUndo && <LowButton onClick={onUndo} disabled={blocked}>{wayBack.button ?? 'Undo this setup'}</LowButton>}
          {onChooseMore && waiting > 0 && <LowButton onClick={onLater} disabled={blocked}>Later</LowButton>}
        </>}
      >
        {onChooseMore && waiting > 0 ? (
          <>
            <GoButton onClick={() => onChooseMore(replace > 0 ? 'replace' : 'licence')} disabled={blocked}>{label}</GoButton>
            {replace > 1 && <SideButton onClick={() => onChooseMore('list')} disabled={blocked}>Let Endstate choose</SideButton>}
          </>
        ) : <GoButton onClick={onDone} disabled={blocked}>Done</GoButton>}
      </StepButtons>
      {/* Above the empty edge of the buttons, which covers what goes under them. */}
      {reminder && <p className="relative z-10 mt-2 text-balance break-words text-center text-[13px] leading-snug text-muted-foreground lg:mt-3">{reminder}</p>}
    </Column>
  );
}
