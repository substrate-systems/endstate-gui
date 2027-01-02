/**
 * "Manage this computer": all apps, which have an update, what changed since the last save, and what
 * nobody could check. With an engine that can do it, a person updates apps here. The words and the
 * numbers come from `manage-model` and `update-words`.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { AppSettings } from '@/settings';
import { FilterChip } from '@/components/ui/filter-chip';
import { Pill } from '@/components/ui/pill';
import { appKey } from '@/lib/answer-shape';
import { useAppsSoFar } from '@/lib/apps-so-far';
import { hide, isHidden } from '@/lib/cut-off';
import { isUnixHost, useHostOs } from '@/lib/host-os';
import { useKeptOrder } from '@/lib/kept-order';
import type { LastUpdateCheck } from '@/lib/last-update-check';
import type { OfferedUpdate } from '@/lib/manage-answer';
import { saidOf, whatIsKnown, type AppRow, type Known, type LookForUpdates } from '@/lib/manage-known';
import { clock, cutOffLine, filterRows, GOES_ON, groupRows, headingFor, installerLine, NOTHING_CHANGES, notLookedAtLine, notReadLine, restartOnDoor, seenBefore, startsBig, stillLooksLine, uncheckedWords, WAITING_TITLE, waitingLine, type Filter, type HeadingAction, type Line, type RowGroup } from '@/lib/manage-model';
import { BY_HAND, BY_HAND_COUNT } from '@/lib/manage-names';
import { formatCount } from '@/lib/pluralize';
import { asLine, withoutStop } from '@/lib/setup-text';
import { onlyHereLine, stepLine, stepProblem, workingTitle } from '@/lib/save-words';
import { useShownStep } from '@/lib/since';
import { needsAnswer, planQuestion, resultGroups, runHeading, wantsSave, type PlanQuestion, type RunGroup } from '@/lib/update-words';
import { useManageLook } from '@/lib/use-manage-look';
import { useSavedSettings } from '@/lib/use-saved-settings';
import { useSaveSteps } from '@/lib/use-saves';
import { isNews, mayRepeat, outcomeOf, type RunAnswer } from '@/lib/update-answer';
import { useUpdateRun, type RunProgress } from '@/lib/use-update-run';
import { cn } from '@/lib/utils';
import { FactLine, type Fact } from '../board/fact-line';
import { LookCard, type LookStep } from '../board/look-card';
import { GoButton, Legend, LowButton, SideButton, StepButtons, StepHeading, Tools, type LegendEntry } from '../board/parts';
import { Column } from '../board/room';
import { AppIcons, AppList, mayPick } from './app-area';
import { AppCard, RunCard } from './app-card';
import type { RunState } from './app-icon';
import { DailyPanel, type SaveSwitch } from './daily-panel';
import { HistoryScreen } from './history-screen';
import { RunList } from './run-list';
import { AfterUpdate, BeforeUpdate, DuringUpdate, RunCounts, type RowOf } from './run-parts';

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
  /** The switch "Keep it up to date", or null for an engine without it. It takes the place of the one above. */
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

const ACTIONS: Record<HeadingAction, string> = { see_changes: 'See them', save: 'Save this computer', show_all: 'Show all', look: 'Try again' };

const NO_ROWS: AppRow[] = [];
const isPartRow = ({ part }: AppRow) => !!part;

/** The app without the answers of the last look. */
const withoutAnswers = ({ key, source, ref, name, maker, description, fromPackage, icon, part }: AppRow): AppRow => ({ key, source, ref, name, maker, description, fromPackage, icon, part, manual: false, update: { kind: 'none' } });

/** The groups of the list while the last look does not hold. `states` are the apps of a run. */
function bareGroups(shown: AppRow[], states: Map<string, RunState> | null): RowGroup[] {
  return (states === null ? [{ id: 'all', title: 'Your apps', rows: shown }] : [
    { id: 'in_run', title: 'In this update', rows: shown.filter((row) => states.has(appKey(row))) },
    { id: 'others', title: 'Other apps', rows: shown.filter((row) => !states.has(appKey(row))) },
  ]).filter((group) => group.rows.length > 0);
}

/** The mark for the end of an app that only an event has told. */
const SO_FAR: Record<ReturnType<typeof outcomeOf>, RunState> = { updated: 'done', restart: 'restart', present: 'present', unknown: 'unsure', refused: 'stays', failed: 'stays', not_started: 'stays' };

/** How far each app of a run is, for its mark. */
function statesOf({ apps, said, current }: RunProgress): Map<string, RunState> {
  return new Map(apps.map(({ key }): [string, RunState] => {
    const last = said[key];
    if (key === current || last?.status === 'updating') return [key, 'updating'];
    return [key, last ? SO_FAR[outcomeOf(last)] : 'waits'];
  }));
}

/** What each app of the preview is, for its mark. */
const statesBefore = ({ asks, free, rows }: PlanQuestion): Map<string, RunState> => new Map([
  ...asks.map((key): [string, RunState] => [key, 'asks']), ...free.map((key): [string, RunState] => [key, 'free']),
  ...rows.filter(({ stays }) => stays).map(({ app }): [string, RunState] => [app.key, 'left']),
]);

const AFTER: Partial<Record<RunGroup['id'], RunState>> = { refused: 'stays', failed: 'stays', unknown: 'unclear', not_started: 'not_started', restart: 'restart', updated: 'done', present: 'present' };
/** What became of each app, for its mark. */
const statesAfter = (groups: readonly RunGroup[]): Map<string, RunState> =>
  new Map(groups.flatMap(({ id, apps }) => { const state = AFTER[id]; return state ? apps.map(({ app }): [string, RunState] => [app.key, state]) : []; }));

/** What the card of an app says after an update. */
function noteAfter(groups: readonly RunGroup[], key: string): string | undefined {
  const group = groups.find(({ apps }) => apps.some(({ app }) => app.key === key));
  const note = group?.apps.find(({ app }) => app.key === key)!.note;
  return group?.id === 'present' ? undefined : group?.id === 'also_changed' ? `${group.title}: ${note}` : note;
}

/** The results of the apps that the search lets through. */
const inSearch = (groups: RunGroup[], query: string): RunGroup[] => groups
  .map((group) => ({ ...group, apps: group.apps.filter(({ app }) => app.name.toLowerCase().includes(query.trim().toLowerCase())) }))
  .filter(({ apps }) => apps.length > 0);

/** A person can also pick an app without an update, so the line says for how many of them there is an update to start. */
function pickedLine(picked: number, updates: number): string {
  if (picked === 0) return 'Click the apps to update';
  if (updates === 0) return picked === 1 ? 'There is no update to start for it' : 'There is no update to start for any of them';
  if (updates === picked) return picked === 1 ? 'It can be updated' : 'All of them can be updated';
  return `${updates} of them can be updated`;
}

/** What the engine waits for, below the title that says that it waits. */
const waitsFor = (wait: Parameters<typeof waitingLine>[0], ...rest: [AppRow[], Date]) => (wait.app ? waitingLine(wait, ...rest) : GOES_ON);

export function ManageScreen({ settings, open, atStart, canLookForUpdates, canUpdate, keepsSaves, save, saveMark, dailyCheck, saveSwitch, onChecked, onRunning, onRestarts, history, onHistory, onSave, onBack }: ManageScreenProps) {
  const os = useHostOs();
  const windows = !isUnixHost(os);
  const linux = os === 'linux';
  const { run, prepare, start, repeat, stop, close } = useUpdateRun(settings);
  const { step, save: saveChanges, undo, clear } = useSaveSteps(settings);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  /** The apps of the last update that got no yes. */
  const [gotNoYes, setGotNoYes] = useState<string[]>([]);
  const idle = atStart || (open && !history && !run && !picked && step?.phase !== 'working');
  const { look, last, lookAgain, changedAt, held } = useManageLook({ settings, canLookForUpdates, keepsSaves, save, saveMark, linux, open, idle, onChecked });
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'icons' | 'list'>('icons');
  const [openKey, setOpenKey] = useState<string | null>(null);
  /** The update that was cut off and whose line the person just hid. */
  const [hidden, setHidden] = useState<Known['cutOff']>();
  const root = useRef<HTMLDivElement>(null);
  const focusTitle = useCallback(() => root.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }), []);

  // A person who opens the screen starts at its heading and with all apps. The card stands outside of the
  // screen, so it closes when the person leaves.
  useEffect(() => {
    setOpenKey(null);
    setPicked(null);
    clear();
    if (!open) return close();
    setFilter('all');
    setQuery('');
    focusTitle();
  }, [open, close, clear, focusTitle]);

  // While a new scan runs, the apps of the last look stay on the screen.
  const shown = look?.apps.phase === 'answered' ? look : look?.apps.phase === 'scanning' ? last : null;
  const hasSettings = useSavedSettings(settings, shown);
  const known = useMemo(() => {
    if (shown?.apps.phase !== 'answered') return null;
    // The next step of the look comes after the command that has the package managers now.
    const updates: LookForUpdates = held && shown.updates.phase === 'looking' && !shown.updates.soFar ? { phase: 'looking', waiting: shown.updates.waiting ?? {} } : shown.updates;
    return whatIsKnown({ scan: shown.apps.answer, updates, save: shown.save, kept: shown.kept, saveError: shown.apps.saveError, at: shown.at, linux, changedAt, hasSettings });
  }, [shown, linux, changedAt, held, hasSettings]);
  const progress = run?.phase === 'running' ? run.progress : null;
  /** The preview, when the person has to answer it. It stays while Endstate looks at the same apps again. */
  const asked = useRef<RunAnswer | null>(null);
  if (run?.phase === 'listed') asked.current = asked.current || needsAnswer(run.plan) ? run.plan : null;
  else if (run?.phase !== 'preparing') asked.current = null;
  const plan = asked.current;
  const question = useMemo(() => plan && planQuestion(plan, windows), [plan, windows]);
  const results = useMemo(() => (run?.phase === 'ended' ? resultGroups(run, windows) : null), [run, windows]);
  /** The part of an update that the page shows. */
  const stage = question ? 'question' as const : run?.phase === 'listed' ? 'preparing' as const : run?.phase;
  const showsApps = run?.phase !== 'failed' && !(results && view === 'list');
  /** The engine works on the save, or the look after it still runs. */
  const settling = !run && step !== null && !known && look?.apps.phase !== 'failed';
  // An update makes the last look old, so a run keeps nothing of it but the names and the icons.
  const bare = progress !== null || results !== null || settling;
  /** Before the answer: the apps of the last look, and those that the engine has seen in this one. */
  const isComing = open && showsApps && !known && !bare && look?.apps.phase !== 'failed';
  const soFar = useAppsSoFar(null);
  const come = useMemo(() => (isComing ? {
    slots: soFar.slots,
    rows: soFar.items.map(({ key, name, icon, part }): AppRow => ({ key, source: '', ref: '', name, icon, part, manual: false, update: { kind: 'none' } })),
  } : null), [isComing, soFar]);

  /** The apps, and behind them the programs that nobody knows more about. */
  const found = useMemo(() => (known?.programs.length ? [...known.rows, ...known.programs] : known?.rows), [known]);
  const ordered = useKeptOrder(come?.rows ?? found ?? NO_ROWS, known !== null, open, isPartRow);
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
  // A new look can take away an app that the person picked, or its update.
  const picking = useMemo(() => (picked && mayUpdate ? new Set(rows.filter((row) => mayPick(row) && picked.has(row.key)).map(({ key }) => key)) : null), [picked, mayUpdate, rows]);
  const pickedOffers = useMemo(() => [...new Set(picking ? rows.filter(({ key }) => picking.has(key)).map(appKey) : [])].filter((key) => offers.has(key)), [picking, rows, offers]);
  const update = (keys: Iterable<string>) => {
    setPicked(null);
    setOpenKey(null);
    setGotNoYes([]);
    void prepare([...keys].flatMap((key) => offers.get(key) ?? []));
  };

  const runStates = useMemo(() => (question ? statesBefore(question) : progress ? statesOf(progress) : results && statesAfter(results)), [question, progress, results]);

  const lastRows = useRef<AppRow[]>([]);
  if (rows.length > 0) lastRows.current = rows;
  const updating = progress !== null;
  const [bareRows, rowsBefore] = useMemo(() => (bare ? [lastRows.current.filter((row) => row.change !== 'gone').map(withoutAnswers), lastRows.current] : [NO_ROWS, NO_ROWS]), [bare]);
  /** The apps that the person had in sight stay in sight, also when their answers are old. */
  const bareVisible = useMemo(() => {
    // The results are about the whole update.
    const inFilter = new Set(filterRows(rowsBefore, results ? 'all' : filter, '').map(({ key }) => key));
    return filterRows(bareRows.filter(({ key }) => inFilter.has(key)), 'all', query);
  }, [bareRows, rowsBefore, results, filter, query]);
  const asks = question && lastRows.current.filter((row) => runStates!.has(appKey(row)));
  const comingVisible = coming ? filterRows(coming.rows, 'all', query) : NO_ROWS;
  const area = asks ? { rows: asks, visible: asks, groups: [] } : coming ? { rows: coming.rows, visible: comingVisible, groups: bareGroups(comingVisible, null) } : bare
    ? { rows: bareRows, visible: bareVisible, groups: bareGroups(bareVisible, runStates) }
    : { rows, visible, groups };
  /** On the first look the search and the frame stand there before the first app, so that nothing moves when it comes. */
  const hasTray = showsApps && (area.rows.length > 0 || isComing);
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
  const restart = known && !updating ? restartOnDoor(known) : undefined;
  useEffect(() => { if (restart !== undefined) tell.current.onRestarts(restart); }, [restart]);

  /** Looks again when the person asks for it. The button goes away until the answer is there. */
  const checkNow = () => {
    focusTitle();
    void lookAgain();
  };

  // Each part of a run has other buttons, so the focus goes to the title that says what happens now.
  const stageBefore = useRef(stage);
  useEffect(() => {
    if (stageBefore.current === stage) return;
    stageBefore.current = stage;
    setOpenKey(null);
    if (open) focusTitle();
  }, [stage, open, focusTitle]);

  useEffect(() => {
    if (run?.phase === 'ended') setGotNoYes(run.results.filter((app) => outcomeOf(app) === 'refused' && mayRepeat(app)).map(({ key }) => key));
  }, [run]);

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
    if (plan && isNews(plan)) void lookAgain();
    close();
  };

  const tryAgain = (keys: string[]) => { begins(); void repeat(keys); };
  const startNow = (only?: string[]) => { begins(); void start(only); };
  // The press that chose the apps is enough when there is nothing to answer.
  const startSoon = useRef(startNow);
  startSoon.current = startNow;
  const isReady = run?.phase === 'listed' && !plan;
  useEffect(() => { if (isReady) startSoon.current(); }, [isReady]);

  const act = (action: HeadingAction): Fact['act'] => ({
    label: ACTIONS[action],
    onPress: () => {
      if (action === 'save') return onSave();
      if (action === 'look') return checkNow();
      setFilter(action === 'see_changes' ? 'changed' : 'all');
      if (action === 'show_all') setQuery('');
      // The pressed button goes away or changes its meaning.
      focusTitle();
    },
  });
  /** A button that goes away with its press, so the focus moves to the title. */
  const then = (label: string, what: () => void): Fact['act'] => ({ label, onPress: () => { setFilter('all'); focusTitle(); what(); } });
  /** Without a save, the button for it stands beside the one for the updates. */
  const factOf = ({ sub, warns, action, keep }: Line): Fact | null => (sub ? { text: sub, warns, act: keep ? then(keep, () => void saveChanges()) : action && act(action) } : null);

  const failed = !run && look?.apps.phase === 'failed' ? look.apps : null;
  const done = stepLine(step);
  const waiting = look?.apps.phase === 'scanning' && look.apps.waiting ? look.apps.waiting : held ? {} : null;
  /** A look of the apps runs, or it waits for another run. The engine names no step of a look for Manage. */
  const lookStep: LookStep | null = !open || run || picking || failed || step?.phase === 'working' ? null
    : (known && !again ? known.waiting : waiting) ? 'waits' : known && !again ? null : 'apps';
  const lookNow = useShownStep(lookStep, `${look?.at} ${lookStep === 'waits'}`);
  /** The person looks at all apps, and not at one group of them. */
  const looksAtAll = filter === 'all' && !query.trim();

  let title: string;
  let line: Fact | null;
  if (run) {
    const heading = question ?? runHeading(run, windows);
    const { problem } = run.phase === 'failed' || run.phase === 'ended' ? run : { problem: undefined };
    title = heading.title;
    line = problem ? { text: asLine([problem.installer ? installerLine(problem.installer, now, 'was') : problem.message, heading.sub].filter(Boolean).map((part) => part!.replace(/\.$/, '')).join('. ')), warns: true } : heading.sub ? { text: asLine(heading.sub) } : null;
  } else if (picking) {
    title = picking.size ? `${formatCount(picking.size, 'app')} picked` : 'Pick some apps';
    line = { text: pickedLine(picking.size, pickedOffers.length) };
  } else if (step?.phase === 'working') {
    title = workingTitle(step.what);
    line = null;
  } else if (failed) {
    title = 'Endstate could not read your apps';
    line = { text: asLine(`${(failed.installer ? installerLine(failed.installer, now) : failed.message).replace(/\.$/, '')}. Nothing on this computer has changed`), warns: true };
  } else if (known) {
    const heading = headingFor(known, { filter, query, now, windows, list: view === 'list' ? { ticks: mayUpdate && offers.size > 1 } : undefined });
    title = !again ? heading.title : waiting ? WAITING_TITLE : 'Checking again';
    // The list has "All" beside its other groups already.
    const isDoubled = view === 'list' && heading.action === 'show_all' && !query.trim();
    line = again && looksAtAll ? { text: waiting ? waitsFor(waiting, lastRows.current, now) : seenBefore(shown!.at, now) } : factOf(isDoubled ? { ...heading, action: undefined } : heading);
  } else {
    title = waiting ? WAITING_TITLE : settling ? 'Checking again' : soFar.from ? 'Looking at this computer' : 'Finding your apps';
    line = waiting ? { text: waitsFor(waiting, lastRows.current, now) }
      : !coming ? null : { text: soFar.from ? seenBefore(soFar.from, now) : NOTHING_CHANGES };
  }

  const askAgain = mayUpdate ? gotNoYes.filter((key) => offers.has(key)) : [];
  /** The update that was cut off, until the person hides the line. */
  const cutOff = known?.cutOff && known.cutOff !== hidden && !isHidden(known.cutOff) ? known.cutOff : null;
  /** The line says it below. It comes before the apps that got no yes, because nothing has the changes of this computer. */
  const saveFailed = known?.keeping?.notSaved && !known.installer && !known.waiting;
  // One line has the most important fact: what the person just did, then what went wrong.
  const wentWrong = stepProblem(step, now);
  if (!run && !picking) {
    if (wentWrong) line = { text: asLine(wentWrong), warns: true, act: step?.phase === 'failed' && step.what === 'save' ? then('Try again', () => void saveChanges()) : then('Hide', clear) };
    else if (done && looksAtAll && !failed) line = { text: done.text, act: done.undo && then('Undo', () => void undo(done.undo!)) };
    else if (cutOff && looksAtAll && !again) line = { text: cutOffLine(cutOff), warns: true, act: { label: 'Hide', onPress: () => { hide(cutOff); setHidden(cutOff); focusTitle(); } } };
    else if (known && looksAtAll && !again && askAgain.length > 0 && !saveFailed) line = { text: `${formatCount(askAgain.length, 'app')} did not get your yes`, warns: true, act: { label: 'Ask again', onPress: () => update(askAgain) } };
    else if (known && looksAtAll && !again && !known.waiting) {
      const problem = notReadLine(known, now);
      if (problem) line = factOf(busy ? { ...problem, action: undefined } : problem);
    }
  }

  const openApp = useCallback((key: string) => setOpenKey(key), []);
  const pick = useCallback((key: string) => setPicked((before) => {
    const after = new Set(before);
    if (!after.delete(key)) after.add(key);
    return after;
  }), []);
  const rowOf = useCallback<RowOf>((app) => lastRows.current.find((row) => appKey(row) === app.key), []);
  const card = area.rows.find((row) => row.key === openKey);
  const tileOf = (key: string) => Array.from(root.current?.querySelectorAll<HTMLElement>('[data-app]') ?? []).find((tile) => tile.dataset.app === key) ?? null;
  // A new look can take away the app of the open card. The card then has nowhere to give the focus back to.
  useEffect(() => {
    if (openKey === null || card) return;
    setOpenKey(null);
    focusTitle();
  }, [openKey, card, focusTitle]);

  const onlyHere = onlyHereLine((look?.kept ?? shown?.kept)?.list, now);
  const notLookedAt = known && notLookedAtLine(known);
  const stillLooks = known && !again && !bare ? stillLooksLine(known) : null;
  /** More than one app can be updated, so a person can pick some of them. */
  const picks = mayUpdate && offers.size > 1;
  const startPicking = () => { setPicked(new Set()); focusTitle(); };
  const stopPicking = () => { setPicked(null); focusTitle(); };
  /** What "Pick all" would add: the apps that the filter and the search show. */
  const others = picking ? visible.filter((row) => mayPick(row) && !picking.has(row.key)) : NO_ROWS;
  // The button goes away with its press, so the focus moves to the title.
  const pickAll = () => { setPicked(new Set([...picking!, ...others.map(({ key }) => key)])); focusTitle(); };
  /** A list without an app to update, such as those you update by hand, has no buttons below it. */
  const hasButtons = view === 'icons' || visible.some((row) => offers.has(appKey(row)));
  /** All apps stand there, and nothing goes on with them. */
  const rests = known !== null && !run && !picking && !bare && !again && !lookNow && hasButtons;
  /** Nothing here waits for the person. */
  const mayEnd = rests && !busy && known.updates === 'answered' && known.unasked.length === 0 && known.counts.updates + known.counts.restart + known.counts.cannotStart === 0;
  const isFirst = known?.save === 'none';
  const hasSaveFor = known?.save === 'compared' && (!saveSwitch || !!known.keeping);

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
      <Column top={!failed && !question && stage !== 'failed'} tight={!!question || !!results} page={failed || stage === 'failed' ? 'nothing' : question ? 'question' : 'apps'} opens={results ? 'results' : undefined}>
        <div aria-live="polite">
          <StepHeading step={stage ?? (picking ? 'pick' : failed ? 'nothing' : known && !again ? 'board' : 'looking')} sub={line ? <FactLine {...line} text={typeof line.text === 'string' ? withoutStop(line.text) : line.text} /> : question ? undefined : ''}>{title}</StepHeading>
        </div>

        {failed && <div className="mt-7 flex justify-center"><GoButton onClick={checkNow}>Try again</GoButton></div>}

        {(hasTray && !question || (results && area.rows.length > 0)) && (
          <Tools search={query} onSearch={setQuery} view={view} onView={setView}>
            {view === 'list' && lastCounts.current && (known || bare) && !results ? <Chips filter={filter} unchecked={uncheckedWords(known?.rows ?? lastRows.current)} counts={bare && filter !== 'unchecked' ? { ...lastCounts.current, unchecked: 0 } : lastCounts.current} onChoose={setFilter} /> : <span className="flex-1" />}
            {view === 'icons' && picks && (
              <Pill aria-pressed={!!picking} onClick={picking ? stopPicking : startPicking} className={cn('h-10 shrink-0 border-foreground/15 bg-card px-[18px] text-[14px] font-semibold text-foreground hover:bg-foreground/[0.07]', picking && 'border-tone bg-tone/[0.16]')}>
                Pick several
              </Pill>
            )}
          </Tools>
        )}

        {results && view === 'list' && (
          <div data-tray className="mt-2.5 lg:mt-3">
            <RunList name="Results" groups={inSearch(results, query)} rowOf={rowOf} onRepeat={tryAgain} />
          </div>
        )}

        {/* One tray from the look to the results, so that every app keeps its tile. */}
        {hasTray && (
          <div data-tray className={question ? 'mt-4 lg:mt-6' : 'mt-2.5 lg:mt-3'}>
            {view === 'icons' || question
              ? <AppIcons narrow={!!question} follow={progress ? area.rows.find((row) => appKey(row) === progress.current)?.key : undefined} rows={area.rows} shown={area.visible} openKey={card?.key ?? null} onOpen={picking ? pick : openApp} picking={picking} run={runStates} coming={coming ?? undefined} comes={!!lookNow?.leaves} unasked={!!known && saysNothing(known)} />
              : area.groups.length > 0 && (
                <AppList
                  groups={area.groups}
                  openKey={card?.key ?? null}
                  onOpen={picking ? pick : openApp}
                  onPick={picks && !picking ? (key) => { startPicking(); pick(key); } : undefined}
                  onUpdateAll={picking && mayUpdate && !query.trim() ? () => update(offers.keys()) : undefined}
                  picking={picking}
                  run={runStates}
                  coming={coming ?? undefined}
                />
              )}
          </div>
        )}

        {/* The list has a number at each group already. */}
        {hasTray && (view === 'icons' || question) && (runStates
          ? <RunCounts states={runStates} stage={question ? 'question' : results ? 'ended' : 'running'} />
          // The numbers of the last look are not those of this one. One that a person pressed stays until they press it again.
          : known && !bare && !(again && filter === 'all') && <Numbers known={known} filter={filter} onChoose={(id) => { setFilter(id); if (id === 'by_hand') setView('list'); }} />)}

        {lookNow && !run && !picking && <LookCard {...lookNow} belowCount={!!known && !again && !known.waiting} />}

        {picking && (
          <StepButtons low={<>{view === 'icons' && picking.size > 0 && others.length > 0 && <LowButton onClick={pickAll}>Pick all</LowButton>}<LowButton onClick={stopPicking}>Cancel</LowButton></>}>
            {picking.size > 0
              ? <GoButton disabled={pickedOffers.length === 0} onClick={() => update(pickedOffers)}>{pickedOffers.length > 0 ? `Update ${pickedOffers.length}` : 'Update'}</GoButton>
              : <SideButton onClick={pickAll}>Pick all</SideButton>}
          </StepButtons>
        )}
        {question && <BeforeUpdate question={question} rowOf={rowOf} working={run?.phase === 'preparing'} onStart={startNow} onLookAgain={() => void repeat([])} onCancel={closeRun} />}
        {progress && <DuringUpdate progress={progress} windows={windows} now={now} apps={lastRows.current} onStop={() => { void stop(); focusTitle(); }} />}
        {results && <AfterUpdate groups={results} isList={view === 'list'} rowOf={rowOf} onRepeat={tryAgain} onSave={wantsSave(run!) ? onSave : undefined} onDone={closeRun} />}
        {run?.phase === 'failed' && (
          <StepButtons>
            <GoButton onClick={() => void prepare(run.chosen)}>Try again</GoButton>
            <SideButton onClick={closeRun}>Back to your apps</SideButton>
          </StepButtons>
        )}

        {/* The lower edge of the buttons covers what stands after them. */}
        {known && !run && !picking && notLookedAt && <p data-testid="manage-not-looked-at" className="mx-auto mt-2 max-w-[720px] text-center text-[13px] text-muted-foreground">{asLine(notLookedAt)}</p>}
        {known && !run && !picking && (hasButtons || stillLooks) && (
          <StepButtons
            low={
              <>
                {hasButtons && !known.waiting && (saveSwitch || dailyCheck) && <DailyPanel save={saveSwitch} check={dailyCheck} hasSave={hasSaveFor} isFirst={isFirst} onlyHere={onlyHere} windows={windows} onSave={onSave} />}
                {stillLooks && !lookNow ? (
                  <p role="status" data-testid="manage-still-looks" className="flex items-center gap-2 px-3.5 text-[14px] text-muted-foreground">
                    <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-tone motion-reduce:hidden" aria-hidden="true" />
                    {stillLooks}
                  </p>
                ) : !busy && (
                  <>
                    {known.checkedAt && <p className="pl-3.5 text-[14px] text-muted-foreground">Checked at {clock(known.checkedAt, now)}</p>}
                    {/* The line below the title has the same button when something did not answer. */}
                    {line?.act?.label !== ACTIONS.look && <LowButton onClick={checkNow}>Check again</LowButton>}
                  </>
                )}
              </>
            }
          >
            {rests && mayUpdate && <GoButton onClick={() => update(offers.keys())}>Update {formatCount(offers.size, 'app')}</GoButton>}
            {mayEnd && <GoButton onClick={onBack}>Done</GoButton>}
            {rests && isFirst && <SideButton onClick={onSave}>Save this computer</SideButton>}
          </StepButtons>
        )}
      </Column>

      {card && bare && <RunCard row={card} note={results ? noteAfter(results, appKey(card)) : runStates ? undefined : 'Endstate looks at this app again'} state={runStates?.get(appKey(card))} anchor={() => tileOf(card.key)} onClose={() => setOpenKey(null)} />}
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
function Chips({ filter, counts, unchecked, onChoose }: { filter: Filter; counts: Known['counts']; /** What was not checked of the apps in that group. */ unchecked: string; onChoose: (filter: Filter) => void }) {
  const chips: Array<[Filter, string]> = [
    ['all', 'All'], ['updates', 'Updates'], ['changed', 'Changed'], ['apps', 'Apps'], ['by_hand', BY_HAND],
    ...(counts.unchecked > 0 ? [['unchecked', startsBig(unchecked)] as [Filter, string]] : []),
  ];
  return (
    <div role="group" aria-label="Show" className="flex min-w-0 flex-1 flex-wrap items-center gap-1 p-1 lg:gap-1.5">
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

/** Nobody looked for updates, so there is nothing to tell the apps apart by. */
const saysNothing = ({ updates, nobodyAnswered }: Known) => updates === 'failed' || nobodyAnswered;

/** How many apps have each state. A press shows only these apps. */
function Numbers({ known, filter, onChoose }: { known: Known; filter: Filter; onChoose: (filter: Filter) => void }) {
  const { counts, restartsUnsure, unasked, save } = known;
  /** Some did not answer, so it matters which apps have an answer. */
  const isPartly = unasked.length > 0 && counts.updates === 0;
  const all: Array<LegendEntry & { id: Filter }> = [
    { id: 'updates', count: counts.updates, label: 'can be updated', mark: 'done' },
    { id: 'restart', count: counts.restart, label: restartsUnsure ? 'may need a restart' : counts.restart === 1 ? 'needs a restart' : 'need a restart', mark: 'restart' },
    { id: 'cannot_start', count: counts.cannotStart, label: 'cannot be updated now', mark: 'blocked' },
    { id: 'changed', count: counts.changed, label: 'changed', mark: 'ring' },
    { id: 'held', count: counts.held, label: counts.held === 1 ? 'stays on its version' : 'stay on their version', mark: 'kept' },
    { id: 'same', count: isPartly ? 0 : counts.same, label: counts.same === 1 ? 'as you saved it' : 'as you saved them', mark: 'solid' },
    { id: 'none', count: isPartly ? counts.none : 0, label: 'no update found', mark: 'solid' },
    { id: 'here', count: save !== 'compared' && !isPartly ? counts.here : 0, label: 'on this computer', mark: 'solid' },
    { id: 'by_hand', count: counts.byHand, label: BY_HAND_COUNT, mark: 'dashed' },
    { id: 'unchecked', count: counts.unchecked, label: uncheckedWords(known.rows), mark: 'unknown' },
  ];
  if (saysNothing(known) || known.waiting) return null;
  return <Legend keep label="How many" entries={all.filter(({ count }) => count! > 0)} chosen={filter} onChoose={(id) => onChoose((id ?? 'all') as Filter)} />;
}
