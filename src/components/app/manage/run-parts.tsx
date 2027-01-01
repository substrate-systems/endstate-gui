/** What stands below the apps before an update, while it runs, and after it. The words come from `update-words`. */

import type { ReactNode } from 'react';
import { appKey } from '@/lib/answer-shape';
import type { AppRow } from '@/lib/manage-known';
import { formatCount } from '@/lib/pluralize';
import type { RunApp } from '@/lib/update-answer';
import { rowsForYou, runningLine, type PlanQuestion, type RunGroup } from '@/lib/update-words';
import { leftIn, type RunProgress } from '@/lib/use-update-run';
import { MacPassword } from '../board/mac-password';
import { LeftForYou, MoreForYou, ROWS_IN_SIGHT, type LeftThing } from '../board/left-for-you';
import { Lifted } from '../board/lifted';
import { GoButton, Legend, LowButton, SideButton, StepButtons, WorkingButton, type LegendEntry } from '../board/parts';
import { useRoom } from '../board/room';
import { WorkCard } from '../board/work-card';
import { AppIcon, type RunState } from './app-icon';

type Named = Pick<RunApp, 'key' | 'source' | 'ref' | 'name'>;
/** The row of an app from the last look, which has its icon. */
export type RowOf = (app: Named) => AppRow | undefined;

const count = (states: ReadonlyMap<string, RunState>, ...of: RunState[]) => [...states.values()].filter((state) => of.includes(state)).length;

/** How many apps have each state. No press filters by them, because all of these apps are in sight. */
function Counts({ entries }: { entries: Array<Omit<LegendEntry, 'fixed'>> }) {
  return <Legend keep label="How many" entries={entries.filter((entry) => entry.count! > 0).map((entry) => ({ ...entry, fixed: true }))} chosen={null} onChoose={() => {}} />;
}

export function RunCounts({ states, stage }: { states: ReadonlyMap<string, RunState>; stage: 'question' | 'running' | 'ended' }) {
  const of = (...some: RunState[]) => count(states, ...some);
  if (stage === 'question') {
    const [asks, free] = [of('asks'), of('free')];
    // Where nothing asks, the title has the number already. The rows below keep their distance to the apps.
    return asks === 0 ? <span aria-hidden="true" className="block h-1.5" /> : <Counts entries={[
      { id: 'asks', count: asks, label: `usually ${asks === 1 ? 'asks' : 'ask'}`, mark: 'done' },
      { id: 'free', count: free, label: `usually ${free === 1 ? 'doesn’t' : 'don’t'}`, mark: 'solid' },
    ]} />;
  }
  return <Counts entries={[
    { id: 'updated', count: of('done'), label: 'updated', mark: 'done' },
    { id: 'restart', count: of('restart'), label: 'needed a restart', mark: 'restart' },
    { id: 'stays', count: of('stays'), label: 'not updated', mark: 'warn' },
    { id: 'unclear', count: of('unclear', 'unsure'), label: stage === 'ended' ? 'not known' : 'without a result yet', mark: 'unknown' },
    { id: 'present', count: of('present'), label: 'up to date already', mark: 'soft' },
    { id: 'left', count: of('waits', 'updating'), label: 'left', mark: 'solid' },
    { id: 'not_started', count: of('not_started'), label: 'not started', mark: 'faded' },
  ]} />;
}

/** The rows that have room, and the button for the others. */
function useRows(things: LeftThing[]): { rows: LeftThing[]; more: ReactNode } {
  const { small } = useRoom();
  const inSight = small ? 1 : ROWS_IN_SIGHT;
  return { rows: things.slice(0, inSight), more: <MoreForYou things={things.slice(inSight)} tone="tone-manage" /> };
}

const pictureOf = (app: Named, rowOf: RowOf) => <AppIcon row={rowOf(app) ?? { ...app, manual: false, update: { kind: 'none' } }} size={36} marks={false} />;

interface QuestionProps {
  question: PlanQuestion;
  rowOf: RowOf;
  /** Endstate asks the engine again, and the question stays. */
  working: boolean;
  onStart: (only?: string[]) => void;
  onLookAgain: () => void;
  onCancel: () => void;
}

/** What the person has to know before the update, and the way to start it. */
export function BeforeUpdate({ question: { asks, free, isPassword, rows: all }, rowOf, working, onStart, onLookAgain, onCancel }: QuestionProps) {
  const { rows, more } = useRows(all.map(({ app, says, stays, again }): LeftThing => ({
    key: app.key, name: app.name, picture: pictureOf(app, rowOf), says, warns: stays, mustRead: true,
    act: again && <WorkingButton working={working} aria-label={`Look again: ${app.name}`} onClick={onLookAgain}>Look again</WorkingButton>,
  })));
  const updates = asks.length + free.length;
  return (
    <>
      <LeftForYou title="Before the update" isBare things={rows} lead={isPassword && <MacPassword isBare title="The password you log in to this Mac with" says="Endstate does not see it. No answer in ten minutes counts as a no" />} />
      <StepButtons low={<>{more}{updates > 0 && <LowButton onClick={onCancel}>Cancel</LowButton>}</>}>
        {updates > 0
          ? <GoButton disabled={working} onClick={() => onStart()}>Update {formatCount(updates, 'app')}</GoButton>
          : <GoButton onClick={onCancel}>Back to your apps</GoButton>}
        {asks.length > 0 && free.length > 0 && <SideButton disabled={working} onClick={() => onStart(free)}>Only the other {free.length === 1 ? 'one' : free.length}</SideButton>}
      </StepButtons>
    </>
  );
}

/** The app at work, and the way to stop after it. */
export function DuringUpdate({ progress, windows, now, apps, onStop }: { progress: RunProgress; windows: boolean; now: Date; /** The apps on the screen. One that another run updates has its name from here. */ apps: AppRow[]; onStop: () => void }) {
  const { text, app } = runningLine(progress, windows, now, apps);
  const row = app && apps.find((row) => appKey(row) === app.key);
  const canStop = !progress.stop && leftIn(progress) > 0;
  return (
    <>
      <WorkCard data-testid="manage-run-line" picture={app && <Lifted key={app.key} app={{ key: row?.key ?? app.key, name: app.name, icon: row?.icon }} size={44} />} name={app?.name} says={text} turn={app ? app.key : text} />
      <StepButtons>
        {canStop ? <SideButton onClick={onStop}>{progress.current ? 'Stop after this app' : 'Stop'}</SideButton> : <span aria-hidden="true" className="h-11 lg:h-12" />}
      </StepButtons>
    </>
  );
}

interface AfterProps {
  groups: readonly RunGroup[];
  /** The list has these rows already. */
  isList: boolean;
  rowOf: RowOf;
  onRepeat: (keys: string[]) => void;
  /** Absent when a save by hand would not help. */
  onSave?: () => void;
  onDone: () => void;
}

/** What the update left for the person, and the way back to the apps. */
export function AfterUpdate({ groups, isList, rowOf, onRepeat, onSave, onDone }: AfterProps) {
  const { rows, more } = useRows(isList ? [] : rowsForYou(groups).map(({ app, says, act, warns }): LeftThing => ({
    key: app.key, name: app.name, picture: pictureOf(app, rowOf), says, warns, mustRead: true,
    act: act && <WorkingButton working={false} aria-label={`${act}: ${app.name}`} onClick={() => onRepeat([app.key])}>{act}</WorkingButton>,
  })));
  const notStarted = groups.find(({ id }) => id === 'not_started')?.apps.filter(({ again }) => again) ?? [];
  return (
    <>
      <LeftForYou things={rows} />
      <StepButtons low={more}>
        <GoButton onClick={onDone}>Done</GoButton>
        {!isList && notStarted.length > 0 && <SideButton onClick={() => onRepeat(notStarted.map(({ app }) => app.key))}>Update the other {notStarted.length === 1 ? 'app' : formatCount(notStarted.length, 'app')}</SideButton>}
        {onSave && <SideButton onClick={onSave}>Save this computer</SideButton>}
      </StepButtons>
    </>
  );
}
