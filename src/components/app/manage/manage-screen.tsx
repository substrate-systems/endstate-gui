/**
 * "Manage this computer": all apps, which have an update, what changed since the last save, and what
 * nobody could check. With an engine that can do it, a person updates apps here. The words and the
 * numbers come from `manage-model` and `update-words`.
 */

import { asLine } from '@/lib/setup-text';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowUp, CircleHelp, LoaderCircle, RotateCw, TriangleAlert } from 'lucide-react';
import type { AppSettings } from '@/settings';
import { Button } from '@/components/ui/button';
import { FilterChip } from '@/components/ui/filter-chip';
import { Pill } from '@/components/ui/pill';
import { Switch } from '@/components/ui/switch';
import { appKey } from '@/lib/answer-shape';
import { useAppsSoFar, type FoundApp } from '@/lib/apps-so-far';
import { hide, isHidden } from '@/lib/cut-off';
import { isUnixHost, useHostOs } from '@/lib/host-os';
import { useKeptOrder } from '@/lib/kept-order';
import type { LastUpdateCheck } from '@/lib/last-update-check';
import type { OfferedUpdate } from '@/lib/manage-answer';
import { saidOf, whatIsKnown, type AppRow, type Known, type LookForUpdates } from '@/lib/manage-known';
import { clock, cutOffLine, filterRows, groupRows, headingFor, installerLine, leftOutOf, notLookedAtLine, notReadLine, restartLine, seenBefore, stillLooksLine, waitingLine, type Filter, type Heading, type HeadingAction, type RowGroup } from '@/lib/manage-model';
import { BY_HAND, BY_HAND_COUNT, DAILY_CHECK_SWITCH } from '@/lib/manage-names';
import { formatCount } from '@/lib/pluralize';
import { onlyHereLine, stepLine, stepProblem, workingTitle } from '@/lib/save-words';
import { nextGroup, planGroups, resultGroups, runHeading, wantsSave } from '@/lib/update-words';
import { useManageLook } from '@/lib/use-manage-look';
import { useSaveSteps } from '@/lib/use-saves';
import { isNews, knowsEnd } from '@/lib/update-answer';
import { useUpdateRun, type RunProgress } from '@/lib/use-update-run';
import { cn } from '@/lib/utils';
import { GoButton, Tools } from '../board/parts';
import { Column } from '../board/room';
import { AppIcons, AppList, type Picking } from './app-area';
import { AppCard, RunCard } from './app-card';
import type { RunState } from './app-icon';
import { DailyPanel, type SaveSwitch } from './daily-panel';
import { HistoryScreen } from './history-screen';
import { LeftOutLine } from './left-out';
import { OnlyHere } from './only-here';
import { AskFoot, DoneFoot, PickFoot, RunFoot, UpdateFoot } from './run-foot';
import { RunList } from './run-list';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

export interface ManageScreenProps {
  settings: AppSettings;
  /** Whether the person is on this screen. It stays mounted, so that a look keeps what it found. */
  open: boolean;
  /** Whether the person is on the start screen, where nothing waits for the engine. */
  atStart: boolean;
  canLookForUpdates: boolean;
  /** Whether the engine reports `commands.install-updates`. */
  canUpdate: boolean;
  /** Whether the engine reports `commands.saves`. */
  keepsSaves: boolean;
  /** The last save of this computer, or '' without one. */
  save: string;
  /** Changes when another save took the place of the last one under the same path. */
  saveMark: string | null;
  /** The switch of the daily check, or null where the engine cannot run one. */
  dailyCheck: { on: boolean; busy: boolean; onChange: (on: boolean) => void } | null;
  /** The switch "Save what changed", or null for an engine without it. It takes the place of the one above. */
  saveSwitch: SaveSwitch | null;
  /** The number of the last look, or null when it no longer holds. */
  onChecked: (check: LastUpdateCheck | null) => void;
  /** How many apps are updated now, and 0 when none. */
  onRunning: (count: number) => void;
  /** What the last look knows about a restart of the computer, or null without one. */
  onRestarts: (line: string | null) => void;
  /** Whether the history stands in the place of the apps. */
  history: boolean;
  onHistory: (open: boolean) => void;
  onSave: () => void;
  onBack: () => void;
}

const HEAD_PILL = 'border-manage/60 bg-manage/[0.16] px-3 py-1 text-sm font-medium text-foreground hover:bg-manage/25';

const ACTIONS: Record<HeadingAction, string> = { see_changes: 'See them', save: 'Save this computer', show_all: 'Show all' };

const NO_ROWS: AppRow[] = [];
const isPartRow = ({ part }: AppRow) => !!part;
/** The engine names the apps of a scan only in its answer. */
const NONE_NAMED: FoundApp[] = [];

/** The app without the answers of the last look. */
const withoutAnswers = ({ key, source, ref, name, maker, description, fromPackage, icon, part }: AppRow): AppRow => ({ key, source, ref, name, maker, description, fromPackage, icon, part, manual: false, update: { kind: 'none' } });

/** The groups of the list while the last look does not hold. `states` are the apps of a run. */
function bareGroups(shown: AppRow[], states: Map<string, RunState> | null): RowGroup[] {
  return (states === null ? [{ id: 'all', title: 'Your apps', rows: shown }] : [
    { id: 'in_run', title: 'In this update', rows: shown.filter((row) => states.has(appKey(row))) },
    { id: 'others', title: 'Other apps', rows: shown.filter((row) => !states.has(appKey(row))) },
  ]).filter((group) => group.rows.length > 0);
}

/** How far each app of a run is, for its mark. */
function statesOf({ apps, said, current }: RunProgress): Map<string, RunState> {
  return new Map(apps.map(({ key }): [string, RunState] => {
    const last = said[key]?.status;
    if (key === current || last === 'updating') return [key, 'updating'];
    if (last === undefined) return [key, 'waits'];
    if (last === 'updated' || last === 'present') return [key, 'done'];
    return [key, knowsEnd(last) ? 'stays' : 'unsure'];
  }));
}

export function ManageScreen({ settings, open, atStart, canLookForUpdates, canUpdate, keepsSaves, save, saveMark, dailyCheck, saveSwitch, onChecked, onRunning, onRestarts, history, onHistory, onSave, onBack }: ManageScreenProps) {
  const os = useHostOs();
  const windows = !isUnixHost(os);
  const linux = os === 'linux';
  const { run, prepare, start, repeat, stop, close } = useUpdateRun(settings);
  const { step, save: saveChanges, undo, clear } = useSaveSteps(settings);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const idle = atStart || (open && !history && !run && !picked && step?.phase !== 'working');
  const { look, last, lookAgain, changedAt, held } = useManageLook({ settings, canLookForUpdates, keepsSaves, save, saveMark, linux, open, idle, onChecked });
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'icons' | 'list'>('icons');
  const [openKey, setOpenKey] = useState<string | null>(null);
  /** The update that was cut off and whose line the person just hid. */
  const [hidden, setHidden] = useState<Known['cutOff']>();
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // A person who opens the screen starts at its heading and with all apps. The card stands outside of the
  // screen, so it closes when the person leaves.
  useEffect(() => {
    setOpenKey(null);
    setPicked(null);
    clear();
    if (!open) return close();
    setFilter('all');
    setQuery('');
    title.current?.focus({ preventScroll: true });
  }, [open, close, clear]);

  // While a new scan runs, the apps of the last look stay on the screen.
  const shown = look?.apps.phase === 'answered' ? look : look?.apps.phase === 'scanning' ? last : null;
  const known = useMemo(() => {
    if (shown?.apps.phase !== 'answered') return null;
    // The next step of the look comes after the command that has the package managers now.
    const updates: LookForUpdates = held && shown.updates.phase === 'looking' && !shown.updates.soFar ? { phase: 'looking', waiting: shown.updates.waiting ?? {} } : shown.updates;
    return whatIsKnown({ scan: shown.apps.answer, updates, save: shown.save, kept: shown.kept, saveError: shown.apps.saveError, at: shown.at, linux, changedAt });
  }, [shown, linux, changedAt, held]);
  const progress = run?.phase === 'running' ? run.progress : null;
  /** The preview and the results take the place of the apps. */
  const showsApps = !run || run.phase === 'preparing' || run.phase === 'running';
  /** The engine works on the save, or the look after it still runs. */
  const settling = !run && step !== null && !known && look?.apps.phase !== 'failed';
  // An update makes the last look old, so a run keeps nothing of it but the names and the icons.
  const bare = progress !== null || settling;
  /** Before the answer: the apps of the last look, and those that the engine has seen in this one. */
  const isComing = open && showsApps && !known && !bare && look?.apps.phase !== 'failed';
  const soFar = useAppsSoFar(NONE_NAMED, { all: false, bySight: true });
  const come = useMemo(() => (isComing ? {
    slots: soFar.slots,
    waits: new Set(soFar.items.filter((item) => item.look === 'wait').map(({ key }) => key)),
    rows: soFar.items.map(({ key, name, icon, part }): AppRow => ({ key, source: '', ref: '', name, icon, part, manual: false, update: { kind: 'none' } })),
  } : null), [isComing, soFar]);

  const isRanked = !!shown && (shown.updates.phase !== 'looking' || !!shown.updates.soFar);
  /** The apps, and behind them the programs that nobody knows more about. */
  const found = useMemo(() => (known?.programs.length ? [...known.rows, ...known.programs] : known?.rows), [known]);
  const ordered = useKeptOrder(come?.rows ?? found ?? NO_ROWS, isRanked, open, isPartRow);
  const rows = known ? ordered : NO_ROWS;
  const coming = come && { ...come, rows: ordered };
  const visible = useMemo(() => filterRows(rows, filter, query), [rows, filter, query]);
  const groups = useMemo(() => (known ? groupRows(known, filter, visible) : []), [known, filter, visible]);
  const now = new Date();

  const again = known !== null && shown === last;
  const busy = held || look !== null && (look.apps.phase === 'scanning' || (look.apps.phase === 'answered' && look.updates.phase === 'looking'));

  /** The updates that a person can start now, by the key of the app. The engine refuses an app that comes twice. */
  const offers = useMemo(() => {
    const updates = new Map((shown ? saidOf(shown.updates)?.updates ?? [] : []).map((update) => [appKey(update), update]));
    return new Map(rows.flatMap((row): Array<[string, OfferedUpdate]> => {
      const update = row.update.kind === 'available' ? updates.get(appKey(row)) : undefined;
      return update ? [[appKey(row), update]] : [];
    }));
  }, [shown, rows]);
  const mayUpdate = canUpdate && offers.size > 0 && !again && !held && !run;
  // A new look can take away the update of an app that the person picked.
  const picking = useMemo((): Picking | null => (picked && mayUpdate
    ? { from: new Set(offers.keys()), picked: new Set([...picked].filter((key) => offers.has(key))) }
    : null), [picked, mayUpdate, offers]);
  const update = (keys: Iterable<string>) => {
    setPicked(null);
    setOpenKey(null);
    void prepare([...keys].flatMap((key) => offers.get(key) ?? []));
  };

  const runStates = useMemo(() => progress && statesOf(progress), [progress]);
  const list = run?.phase === 'listed' ? planGroups(run.plan, windows) : run?.phase === 'ended' ? resultGroups(run) : null;
  const next = run?.phase === 'ended' ? nextGroup(list!) : undefined;

  const lastRows = useRef<AppRow[]>([]);
  if (rows.length > 0) lastRows.current = rows;
  const updating = progress !== null;
  const bareRows = useMemo(() => (bare ? lastRows.current.filter((row) => row.change !== 'gone').map(withoutAnswers) : []), [bare]);
  /** The apps that the person had in sight stay in sight, also when their answers are old. */
  const bareVisible = useMemo(() => {
    const inFilter = new Set(filterRows(lastRows.current, filter, '').map(({ key }) => key));
    return filterRows(bareRows.filter(({ key }) => inFilter.has(key)), 'all', query);
  }, [bareRows, filter, query]);
  const area = coming ? { rows: coming.rows, visible: coming.rows, groups: [] } : bare
    ? { rows: bareRows, visible: bareVisible, groups: bareGroups(bareVisible, runStates) }
    : { rows, visible, groups };
  /** The filters of the list. During a run they are those of the last look. */
  const lastCounts = useRef<Known['counts'] | null>(null);
  if (known) lastCounts.current = known.counts;

  const runningApps = progress?.apps.length ?? 0;
  const tell = useRef({ onRunning, onRestarts, onChecked });
  tell.current = { onRunning, onRestarts, onChecked };
  useEffect(() => {
    tell.current.onRunning(runningApps);
    if (runningApps === 0) return;
    // The number and the restart on the start screen are from before these updates.
    tell.current.onChecked(null);
    tell.current.onRestarts(null);
  }, [runningApps]);
  // Without a look, what the last one said about a restart still holds: a restart of the computer ends this app.
  const restart = known && !updating ? restartLine(known) : undefined;
  useEffect(() => { if (restart !== undefined) tell.current.onRestarts(restart); }, [restart]);

  /** Looks again when the person asks for it. The button goes away until the answer is there. */
  const checkNow = () => {
    title.current?.focus({ preventScroll: true });
    void lookAgain();
  };

  // Each part of a run has other buttons, so the focus goes to the title that says what happens now.
  const phase = run?.phase;
  const phaseBefore = useRef(phase);
  useEffect(() => {
    if (phaseBefore.current === phase) return;
    phaseBefore.current = phase;
    setOpenKey(null);
    if (open) title.current?.focus({ preventScroll: true });
  }, [phase, open]);

  /** Set by a run: what it did can leave the filter of the person without any app. */
  const hasRun = useRef(false);
  useEffect(() => {
    if (!known || again || run || !hasRun.current) return;
    hasRun.current = false;
    if (filter !== 'all' && filterRows(rows, filter, '').length === 0) setFilter('all');
  }, [known, again, run, filter, rows]);

  /** Before a run begins. The filter and the search stay as the person has them. */
  const begins = () => {
    hasRun.current = true;
    setOpenKey(null);
    // The run makes a save of its own, so "Undo" would no longer fit.
    clear();
  };

  /** Goes back to the apps. */
  const closeRun = () => {
    if (run?.phase === 'listed' && isNews(run.plan)) void lookAgain();
    close();
  };

  const tryAgain = (keys: string[]) => { if (phase === 'ended') begins(); void repeat(keys); };

  const done = stepLine(step);
  let heading: Heading;
  if (run) {
    heading = runHeading(run, windows);
  } else if (picking) {
    heading = { title: picking.picked.size ? `${formatCount(picking.picked.size, 'app')} picked` : 'Pick some apps', sub: 'Click the apps to update' };
  } else if (step?.phase === 'working') {
    heading = { title: workingTitle(step.what) };
  } else if (look?.apps.phase === 'failed') {
    heading = { title: 'Your apps could not be read', sub: look.apps.installer ? installerLine(look.apps.installer, now) : look.apps.message };
  } else if (known && (!again || filter !== 'all' || query.trim())) {
    heading = headingFor(known, { filter, query, now, windows, list: view === 'list' ? { ticks: mayUpdate && offers.size > 1 } : undefined });
    // The list has "All" beside its other groups already.
    if (view === 'list' && heading.action === 'show_all' && !query.trim()) heading = { ...heading, action: undefined };
    // What the person just did comes first. After an "Undo" the changes stand there again and say it.
    if (done && step?.phase === 'saved' && filter === 'all' && !query.trim()) heading = { ...heading, sub: done.text, action: undefined, keep: undefined };
  } else {
    const waiting = look?.apps.phase === 'scanning' && look.apps.waiting ? look.apps.waiting : held && {};
    heading = {
      title: again || settling ? 'Checking again' : 'Finding your apps',
      sub: done ? done.text : isComing ? undefined : waiting ? waitingLine(waiting, lastRows.current, now) : again ? seenBefore(shown!.at, now) : undefined,
    };
  }
  /** What Endstate does while no app of this look is there. */
  const comes = coming && (look?.apps.phase === 'scanning' && look.apps.waiting ? waitingLine(look.apps.waiting, lastRows.current, now)
    : held ? waitingLine({}, lastRows.current, now)
      : soFar.from ? seenBefore(soFar.from, now) : 'Asking the package managers');

  const act = (action: HeadingAction) => {
    if (action === 'save') return onSave();
    setFilter(action === 'see_changes' ? 'changed' : 'all');
    // The pressed button goes away or changes its meaning.
    title.current?.focus({ preventScroll: true });
  };

  /** Does what a button of the heading says. The button goes away, so the focus moves to the title. */
  const then = (what: () => void) => {
    setFilter('all');
    title.current?.focus({ preventScroll: true });
    what();
  };

  const openApp = useCallback((key: string) => setOpenKey(key), []);
  const pick = useCallback((key: string) => setPicked((before) => {
    const row = lastRows.current.find((row) => row.key === key);
    const after = new Set(before);
    if (row && !after.delete(appKey(row))) after.add(appKey(row));
    return after;
  }), []);
  const card = area.rows.find((row) => row.key === openKey);
  const tileOf = (key: string) => Array.from(root.current?.querySelectorAll<HTMLElement>('[data-app]') ?? []).find((tile) => tile.dataset.app === key) ?? null;
  // A new look can take away the app of the open card. The card then has nowhere to give the focus back to.
  useEffect(() => {
    if (openKey === null || card) return;
    setOpenKey(null);
    title.current?.focus({ preventScroll: true });
  }, [openKey, card]);

  const problem = stepProblem(step, now) ?? (run
    ? run.phase === 'failed' || run.phase === 'ended' ? run.problem && (run.problem.installer ? installerLine(run.problem.installer, now, 'was') : run.problem.message) : null
    : known && !again ? notReadLine(known, now, heading.asks) : null);
  const cutOff = known?.cutOff && !run && known.cutOff !== hidden && !isHidden(known.cutOff) ? known.cutOff : null;
  // The list is there before the apps are, so "Saved 2 changes" does not stand alone while the look goes on.
  const onlyHere = onlyHereLine((look?.kept ?? shown?.kept)?.list, now);
  const showsOnlyHere = !!onlyHere && (!run || (run.phase === 'ended' && !wantsSave(run))) && !picking && step?.phase !== 'working' && heading.action !== 'save';
  const notLookedAt = known && notLookedAtLine(known);
  const leftOut = known && mayUpdate ? leftOutOf(known) : [];
  const stillLooks = known && !again && !bare ? stillLooksLine(known) : null;
  /** More than one app can be updated, so a person can pick some of them. */
  const picks = mayUpdate && offers.size > 1;
  const startPicking = () => { setPicked(new Set()); title.current?.focus({ preventScroll: true }); };
  const stopPicking = () => { setPicked(null); title.current?.focus({ preventScroll: true }); };
  /** All apps stand there, and nothing goes on with them. */
  const rests = known !== null && !run && !picking && !bare && !again && view === 'icons';
  /** The button for it stands beside the one for the updates. */
  const mayEnd = rests && !mayUpdate && !busy && known.counts.updates === 0;
  const savesFirst = (rests && mayUpdate || mayEnd) && heading.action === 'save';
  const checkAgain = <Button variant="link" size="inline" className="font-medium text-manage" onClick={checkNow}>Check again</Button>;

  // An "Undo" of before does not fit any more when the person comes back from the history.
  useEffect(() => { if (history) clear(); }, [history, clear]);
  if (history) return <HistoryScreen settings={settings} rowOf={(key) => lastRows.current.find((row) => row.key === key)} onSave={onSave} onBack={() => onHistory(false)} />;

  const onKeyDown = (event: KeyboardEvent) => {
    // The card and other dialogs close themselves with this key.
    if (event.key !== 'Escape' || event.defaultPrevented || card || !root.current?.contains(event.target as Node)) return;
    if (run && !progress) return closeRun();
    if (picked) return setPicked(null);
    if (query) return setQuery('');
    if (filter !== 'all') return setFilter('all');
    onBack();
  };

  return (
    <div ref={root} onKeyDown={onKeyDown} data-testid="manage-screen" className="tone-manage flex h-full flex-col">
      <Column top>
        <div aria-live="polite" className="flex min-h-[77px] w-full flex-col items-center text-center lg:min-h-[92px]">
          <h1 ref={title} tabIndex={-1} className="max-w-full break-words text-[34px] font-semibold leading-tight tracking-[-0.032em] tabular-nums outline-none lg:text-[46px]">
            {heading.title}
          </h1>
          {(heading.due || heading.sub || (heading.action && !savesFirst) || bare) && (
            <div className="mt-1 flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[15px] text-muted-foreground lg:text-[17px]">
              {(bare || (busy && known && !stillLooks)) && <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-manage motion-reduce:hidden" aria-hidden="true" />}
              {(heading.due || heading.sub) && <p className="min-w-0 break-words">{asLine([heading.due, heading.sub].filter(Boolean).join('. '))}</p>}
              {done?.undo && heading.sub === done.text && <Pill onClick={() => then(() => void undo(done.undo!))} className={HEAD_PILL}>Undo</Pill>}
              {heading.keep && <Pill onClick={() => then(() => void saveChanges())} className={HEAD_PILL}>{heading.keep}</Pill>}
              {heading.action && !savesFirst && (
                <Pill onClick={() => act(heading.action!)} className={HEAD_PILL}>
                  {ACTIONS[heading.action]}
                </Pill>
              )}
            </div>
          )}
        </div>

        {showsOnlyHere && <OnlyHere line={onlyHere} onSave={onSave} className="mt-1.5 max-w-full break-words text-center text-sm text-muted-foreground" />}

        {problem && (
          <div role="status" data-testid="manage-problem" className="mx-auto mt-1.5 flex w-fit max-w-full items-start gap-2 text-sm lg:mt-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p className="min-w-0 break-words">{problem} {!run && !busy && known?.updates !== 'unsupported' && checkAgain}</p>
          </div>
        )}

        {cutOff && (
          <div role="status" data-testid="manage-cut-off" className="mx-auto mt-1.5 flex w-fit max-w-full items-start gap-2 text-sm lg:mt-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p className="min-w-0 break-words">
              {cutOffLine(cutOff)}{' '}
              <Button
                variant="link"
                size="inline"
                aria-label="Hide this message"
                className="font-medium text-manage"
                onClick={() => { hide(cutOff); setHidden(cutOff); title.current?.focus({ preventScroll: true }); }}
              >
                Hide
              </Button>
            </p>
          </div>
        )}

        {!run && look?.apps.phase === 'failed' && <div className="mt-5 flex justify-center"><GoButton onClick={checkNow}>Try again</GoButton></div>}

        {list && list.length > 0 && (
          <div data-tray className="mt-3 lg:mt-4">
            <RunList
              name={run?.phase === 'ended' ? 'Results' : 'What will happen'}
              groups={list}
              rowOf={(app) => lastRows.current.find((row) => appKey(row) === app.key)}
              onRepeat={tryAgain}
              main={next}
            />
          </div>
        )}

        {comes && (
          <p data-testid="manage-look" className="mt-3 flex h-10 items-center justify-center gap-2.5 text-center text-[15px] text-muted-foreground lg:mt-5">
            <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-manage motion-reduce:hidden" aria-hidden="true" />
            <span aria-live="polite">{comes}</span>
          </p>
        )}

        {showsApps && !coming && area.rows.length > 0 && (
          <Tools search={query} onSearch={setQuery} view={view} onView={setView}>
            {view === 'list' && lastCounts.current && (known || bare) ? <Chips filter={filter} counts={bare && filter !== 'unchecked' ? { ...lastCounts.current, unchecked: 0 } : lastCounts.current} onChoose={setFilter} /> : <span className="flex-1" />}
            {view === 'icons' && picks && (
              <Pill aria-pressed={!!picking} onClick={picking ? stopPicking : startPicking} className={cn('h-10 shrink-0 border-foreground/15 px-4 text-[14px] font-medium text-foreground hover:bg-foreground/[0.07]', picking && 'border-manage bg-manage/[0.16]')}>
                Pick several
              </Pill>
            )}
          </Tools>
        )}

        {/* One tray from the look to the answer, so that every app keeps its tile. */}
        {showsApps && area.rows.length > 0 && (
          <div data-tray className="mt-2.5 lg:mt-3">
            {coming || view === 'icons'
              ? <AppIcons rows={area.rows} shown={area.visible} openKey={card?.key ?? null} onOpen={picking ? pick : openApp} picking={picking} run={runStates} coming={coming ?? undefined} />
              : area.groups.length > 0 && (
                <AppList
                  groups={area.groups}
                  openKey={card?.key ?? null}
                  onOpen={picking ? pick : openApp}
                  onPick={picks && !picking ? (key) => { startPicking(); pick(key); } : undefined}
                  onUpdateAll={mayUpdate && !picking && !query.trim() ? () => update(offers.keys()) : undefined}
                  picking={picking}
                  run={runStates}
                />
              )}
          </div>
        )}

        {/* What stands below the apps has one height in each state, so that no app moves when a button comes or goes. */}
        <div className={cn('flow-root', showsApps && (view === 'icons' || picking || bare) && 'min-h-[126px] lg:min-h-[148px]')}>
          {/* The list has a number at each group already. */}
          {showsApps && view === 'icons' && !coming && area.rows.length > 0 && (known && !bare ? <Numbers known={known} filter={filter} onChoose={setFilter} /> : <div className={NUMBERS} />)}

          {picking && (
            <PickFoot
              count={offers.size}
              picked={picking.picked.size}
              onUpdate={() => update(picking.picked)}
              // The button goes away with its press, so the focus moves to the title.
              onPick={() => { setPicked(new Set(offers.keys())); title.current?.focus({ preventScroll: true }); }}
              onCancel={stopPicking}
            />
          )}
          {rests && mayUpdate && <UpdateFoot count={offers.size} onUpdate={() => update(offers.keys())} onSave={savesFirst ? onSave : undefined} />}
          {mayEnd && (heading.asks ? <AskFoot onAsk={checkNow} /> : <DoneFoot onDone={onBack} onSave={savesFirst ? onSave : undefined} />)}
          {known && !run && !picking && view === 'icons' && !(rests && mayUpdate) && !mayEnd && <div className="mt-3 h-11 lg:mt-4 lg:h-12" />}
          {view === 'icons' && leftOut.length > 0 && <LeftOutLine groups={leftOut} />}
          {run && (
            <RunFoot
              apps={lastRows.current}
              run={run}
              windows={windows}
              now={now}
              onStart={() => { begins(); void start(); }}
              onAgain={() => void prepare(run.chosen)}
              onStop={() => { void stop(); title.current?.focus({ preventScroll: true }); }}
              onSave={onSave}
              onClose={closeRun}
              repeat={next?.repeat ? { label: next.repeat, onPress: () => tryAgain(next.apps.map(({ app }) => app.key)) } : undefined}
            />
          )}

          {known && !run && !picking && (view === 'icons' || stillLooks || notLookedAt) && (
            <div className="mt-2.5 flex flex-col items-center gap-2 text-sm lg:mt-3">
              <div className="flex min-h-6 flex-wrap items-center justify-center gap-x-8 gap-y-2">
                {stillLooks && (
                  <p role="status" data-testid="manage-still-looks" className="flex items-center gap-2 text-muted-foreground">
                    <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-manage motion-reduce:hidden" aria-hidden="true" />
                    {stillLooks}
                  </p>
                )}
                {view === 'icons' && !busy && (known.checkedAt || !problem) && (
                  <p className="text-muted-foreground">{known.checkedAt && `Checked at ${clock(known.checkedAt, now)}. `}{!problem && !heading.asks && checkAgain}</p>
                )}
                {view === 'icons' && saveSwitch && known.save !== 'none' && <DailyPanel {...saveSwitch} hasSave={known.save === 'compared' && !!known.keeping} onlyHere={onlyHere} onSave={onSave} />}
                {view === 'icons' && !saveSwitch && dailyCheck && save && (dailyCheck.on || known.save !== 'unreadable') && (
                  <div className="flex items-center gap-2.5">
                    <label htmlFor="manage-daily-check">{DAILY_CHECK_SWITCH}</label>
                    <Switch id="manage-daily-check" checked={dailyCheck.on} disabled={dailyCheck.busy} onCheckedChange={dailyCheck.onChange} />
                  </div>
                )}
              </div>
              {notLookedAt && <p data-testid="manage-not-looked-at" className="max-w-[720px] text-center text-[13px] text-muted-foreground">{asLine(notLookedAt)}</p>}
            </div>
          )}
        </div>
      </Column>

      {card && bare && <RunCard row={card} note={runStates ? undefined : 'Endstate looks at this app again'} state={runStates?.get(appKey(card))} anchor={() => tileOf(card.key)} onClose={() => setOpenKey(null)} />}
      {card && known && !bare && (
        <AppCard
          row={card}
          known={known}
          now={now}
          anchor={() => tileOf(card.key)}
          onClose={() => setOpenKey(null)}
          onUpdate={mayUpdate && offers.has(appKey(card)) ? () => update([appKey(card)]) : undefined}
        />
      )}
    </div>
  );
}

/** The groups of the list. */
function Chips({ filter, counts, onChoose }: { filter: Filter; counts: Known['counts']; onChoose: (filter: Filter) => void }) {
  const chips: Array<[Filter, string]> = [
    ['all', 'All'], ['updates', 'Updates'], ['changed', 'Changed'], ['apps', 'Apps'], ['by_hand', BY_HAND],
    ...(counts.unchecked > 0 ? [['unchecked', 'Not checked'] as [Filter, string]] : []),
  ];
  return (
    <div role="group" aria-label="Show" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto p-1 lg:gap-1.5">
      {chips.map(([id, name]) => {
        const on = filter === id;
        return (
          <FilterChip
            key={id}
            pressed={on}
            onClick={() => onChoose(id)}
            className={cn('h-[34px] shrink-0 rounded-full border px-2.5 text-[13px] lg:px-3 lg:text-sm', on ? 'border-manage bg-manage/[0.18]' : 'border-border hover:bg-foreground/[0.05]', FOCUS)}
          >
            {name}
          </FilterChip>
        );
      })}
    </div>
  );
}

/** One row, also when it is wider than the apps. */
const NUMBERS = 'mx-auto mt-2 flex min-h-7 flex-wrap justify-center gap-x-1 lg:relative lg:left-1/2 lg:mx-0 lg:mt-3 lg:min-h-8 lg:w-max lg:max-w-[calc(100vw-48px)] lg:-translate-x-1/2';

/** What each mark means and how many apps have it. A press shows only these apps. */
function Numbers({ known: { counts, restartsUnsure }, filter, onChoose }: { known: Known; filter: Filter; onChoose: (filter: Filter) => void }) {
  const dot = 'h-3 w-3 shrink-0';
  const keys: Array<[Filter, number, string, ReactNode]> = [
    ['updates', counts.updates, 'can be updated', <span className={cn(dot, 'rounded-full bg-manage')} />],
    ['restart', counts.restart, restartsUnsure ? 'may need a restart' : counts.restart === 1 ? 'needs a restart' : 'need a restart', <RotateCw className="h-3.5 w-3.5 text-manage" strokeWidth={2.6} />],
    ['cannot_start', counts.cannotStart, 'cannot be updated now', <ArrowUp className="h-3.5 w-3.5 rounded-full border border-manage text-manage" strokeWidth={2.6} />],
    ['changed', counts.changed, 'changed', <span className={cn(dot, 'rounded-[4px] border-2 border-manage')} />],
    ['held', counts.held, counts.held === 1 ? 'stays on its version' : 'stay on their version', <span className={cn(dot, 'rounded-full border-2 border-manage')} />],
    ['same', counts.same, counts.same === 1 ? 'as you saved it' : 'as you saved them', <span className={cn(dot, 'rounded-[4px] bg-manage')} />],
    ['by_hand', counts.byHand, BY_HAND_COUNT, <span className={cn(dot, 'rounded-[4px] border-2 border-dashed border-muted-foreground')} />],
    ['unchecked', counts.unchecked, 'not checked', <CircleHelp className="h-3.5 w-3.5 text-muted-foreground" />],
  ];
  const some = keys.filter(([, count]) => count > 0);
  if (some.length === 0) return <div className={NUMBERS} />;
  return (
    <div role="group" aria-label="How many" className={NUMBERS}>
      {some.map(([id, count, text, mark]) => {
        const on = filter === id;
        const inside = (
          <>
            <span aria-hidden="true" className="flex">{mark}</span>
            <span><b className="mr-0.5 font-semibold tabular-nums text-foreground">{count}</b> {text}</span>
          </>
        );
        const shape = 'flex h-7 items-center gap-2 rounded-full px-2 text-[13px] text-muted-foreground lg:h-8 lg:px-2.5 lg:text-[15px]';
        return (
          <FilterChip key={id} pressed={on} onClick={() => onChoose(on ? 'all' : id)} className={cn(shape, on ? 'bg-manage/[0.18] text-foreground' : 'hover:bg-foreground/[0.07] hover:text-foreground', FOCUS)}>
            {inside}
          </FilterChip>
        );
      })}
    </div>
  );
}
