/**
 * "Manage this computer": all apps, which have an update, what changed since the last save, and what
 * nobody could check. With an engine that can do it, a person updates apps here. The words and the
 * numbers come from `manage-model` and `update-words`.
 */

import { asLine } from '@/lib/setup-text';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowUp, CircleHelp, Hand, LayoutGrid, List, LoaderCircle, RotateCw, Search, TriangleAlert, X } from 'lucide-react';
import type { AppSettings } from '@/settings';
import { Button } from '@/components/ui/button';
import { FilterChip } from '@/components/ui/filter-chip';
import { Input } from '@/components/ui/input';
import { Pill } from '@/components/ui/pill';
import { Switch } from '@/components/ui/switch';
import { appKey } from '@/lib/answer-shape';
import { hide, isHidden } from '@/lib/cut-off';
import { isUnixHost, useHostOs } from '@/lib/host-os';
import type { LastUpdateCheck } from '@/lib/last-update-check';
import type { OfferedUpdate } from '@/lib/manage-answer';
import { whatIsKnown, type AppRow, type Known } from '@/lib/manage-known';
import { clock, cutOffLine, filterRows, groupRows, headingFor, installerLine, leftOutOf, notLookedAtLine, notReadLine, restartLine, waitingLine, type Filter, type Heading, type HeadingAction, type RowGroup } from '@/lib/manage-model';
import { BY_HAND, BY_HAND_COUNT, DAILY_CHECK_SWITCH } from '@/lib/manage-names';
import { formatCount } from '@/lib/pluralize';
import { onlyHereLine, stepLine, stepProblem, workingTitle } from '@/lib/save-words';
import { planGroups, resultGroups, runHeading, wantsSave } from '@/lib/update-words';
import { useManageLook } from '@/lib/use-manage-look';
import { useSaveSteps } from '@/lib/use-saves';
import { isNews, knowsEnd } from '@/lib/update-answer';
import { useUpdateRun, type RunProgress } from '@/lib/use-update-run';
import { cn } from '@/lib/utils';
import { AppIcons, AppList, AppsToCome, type Picking } from './app-area';
import { AppCard, RunCard } from './app-card';
import type { RunState } from './app-icon';
import { DailyPanel, type SaveSwitch } from './daily-panel';
import { HistoryScreen } from './history-screen';
import { LeftOutLine } from './left-out';
import { OnlyHere } from './only-here';
import { PickFoot, RunFoot, UpdateFoot } from './run-foot';
import { RunList } from './run-list';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

export interface ManageScreenProps {
  settings: AppSettings;
  /** Whether the person is on this screen. It stays mounted, so that a look can go on. */
  open: boolean;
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

/** The app without the answers of the last look. */
const withoutAnswers = ({ key, source, ref, name, maker, icon }: AppRow): AppRow => ({ key, source, ref, name, maker, icon, manual: false, update: { kind: 'none' } });

/** The groups of the list while the last look does not hold. `states` are the apps of a run. */
function bareGroups(rows: AppRow[], states: Map<string, RunState> | null, query: string): RowGroup[] {
  const shown = filterRows(rows, 'all', query);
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

export function ManageScreen({ settings, open, canLookForUpdates, canUpdate, keepsSaves, save, saveMark, dailyCheck, saveSwitch, onChecked, onRunning, onRestarts, history, onHistory, onSave, onBack }: ManageScreenProps) {
  const os = useHostOs();
  const windows = !isUnixHost(os);
  const linux = os === 'linux';
  const { run, prepare, start, repeat, stop, close } = useUpdateRun(settings);
  const { step, save: saveChanges, undo, clear } = useSaveSteps(settings);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const { look, last, lookAgain, changedAt, held } = useManageLook({ settings, canLookForUpdates, keepsSaves, save, saveMark, linux, open, onChecked });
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
  const known = useMemo(() => (shown?.apps.phase === 'answered'
    ? whatIsKnown({ scan: shown.apps.answer, updates: shown.updates, save: shown.save, kept: shown.kept, saveError: shown.apps.saveError, at: shown.at, linux, changedAt })
    : null), [shown, linux, changedAt]);
  const rows = useMemo(() => known?.rows ?? [], [known]);
  const visible = useMemo(() => filterRows(rows, filter, query), [rows, filter, query]);
  const groups = useMemo(() => (known ? groupRows(known, filter, visible) : []), [known, filter, visible]);
  const now = new Date();

  const again = known !== null && shown === last;
  const busy = held || look !== null && (look.apps.phase === 'scanning' || (look.apps.phase === 'answered' && look.updates.phase === 'looking'));

  /** The updates that a person can start now, by the key of the app. The engine refuses an app that comes twice. */
  const offers = useMemo(() => {
    const updates = new Map(shown?.updates.phase === 'answered' ? shown.updates.answer.updates.map((update) => [appKey(update), update]) : []);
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

  const progress = run?.phase === 'running' ? run.progress : null;
  const runStates = useMemo(() => progress && statesOf(progress), [progress]);
  const list = run?.phase === 'listed' ? planGroups(run.plan, windows) : run?.phase === 'ended' ? resultGroups(run) : null;
  /** The preview and the results take the place of the apps. */
  const showsApps = !run || run.phase === 'preparing' || run.phase === 'running';

  // An update makes the last look old, so a run keeps nothing of it but the names and the icons.
  const lastRows = useRef<AppRow[]>([]);
  if (rows.length > 0) lastRows.current = rows;
  const updating = progress !== null;
  /** The engine works on the save, or the look after it still runs. */
  const settling = !run && step !== null && !known && look?.apps.phase !== 'failed';
  const bare = updating || settling;
  const bareRows = useMemo(() => (bare ? lastRows.current.filter((row) => row.change !== 'gone').map(withoutAnswers) : []), [bare]);
  const area = bare
    ? { rows: bareRows, visible: filterRows(bareRows, 'all', query), groups: bareGroups(bareRows, runStates, query) }
    : { rows, visible, groups };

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

  /** Before a run begins, the screen goes back to all apps. */
  const allApps = () => {
    setOpenKey(null);
    setFilter('all');
    setQuery('');
    // The run makes a save of its own, so "Undo" would no longer fit.
    clear();
  };

  /** Goes back to the apps. */
  const closeRun = () => {
    if (run?.phase === 'listed' && isNews(run.plan)) void lookAgain();
    close();
  };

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
    heading = headingFor(known, { filter, query, now, windows });
    // What the person just did comes first. After an "Undo" the changes stand there again and say it.
    if (done && step?.phase === 'saved' && filter === 'all' && !query.trim()) heading = { ...heading, sub: done.text, action: undefined, keep: undefined };
  } else {
    const waiting = look?.apps.phase === 'scanning' && look.apps.waiting ? look.apps.waiting : held && {};
    heading = {
      title: again || settling ? 'Checking again' : 'Finding your apps',
      sub: done ? done.text : waiting ? waitingLine(waiting, lastRows.current, now) : again ? `You see what Endstate found at ${clock(shown!.at, now)}` : undefined,
    };
  }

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
    : known && !again ? notReadLine(known, now) : null);
  const cutOff = known?.cutOff && !run && known.cutOff !== hidden && !isHidden(known.cutOff) ? known.cutOff : null;
  // The list is there before the apps are, so "Saved 2 changes" does not stand alone while the look goes on.
  const onlyHere = onlyHereLine((look?.kept ?? shown?.kept)?.list, now);
  const showsOnlyHere = !!onlyHere && (!run || (run.phase === 'ended' && !wantsSave(run))) && !picking && step?.phase !== 'working' && heading.action !== 'save';
  const notLookedAt = known && notLookedAtLine(known);
  const leftOut = known && mayUpdate ? leftOutOf(known) : [];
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
    <div ref={root} onKeyDown={onKeyDown} data-testid="manage-screen" className="mx-auto flex min-h-full max-w-[980px] flex-col items-center gap-2 px-5 pb-3 pt-3 lg:gap-3 lg:pb-5 lg:pt-4">
      <div aria-live="polite" className="flex min-h-[78px] w-full flex-col items-center text-center lg:min-h-[92px]">
        <h1 ref={title} tabIndex={-1} className="max-w-full break-words text-[34px] font-semibold leading-tight tracking-[-0.032em] tabular-nums outline-none lg:text-[46px]">
          {heading.title}
        </h1>
        {(heading.due || heading.sub || heading.action || bare) && (
          <div className="mt-1 flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[15px] text-muted-foreground lg:text-[17px]">
            {(bare || (busy && known)) && <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-manage motion-reduce:hidden" aria-hidden="true" />}
            {(heading.due || heading.sub) && <p className="min-w-0 break-words">{asLine([heading.due, heading.sub].filter(Boolean).join('. '))}</p>}
            {done?.undo && heading.sub === done.text && <Pill onClick={() => then(() => void undo(done.undo!))} className={HEAD_PILL}>Undo</Pill>}
            {heading.keep && <Pill onClick={() => then(() => void saveChanges())} className={HEAD_PILL}>{heading.keep}</Pill>}
            {heading.action && (
              <Pill onClick={() => act(heading.action!)} className={HEAD_PILL}>
                {ACTIONS[heading.action]}
              </Pill>
            )}
          </div>
        )}
      </div>

      {showsOnlyHere && <OnlyHere line={onlyHere} onSave={onSave} className="max-w-full break-words text-center text-sm text-muted-foreground max-lg:-mt-1.5" />}

      {problem && (
        <div role="status" data-testid="manage-problem" className="flex max-w-full items-start gap-2 text-sm">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p className="min-w-0 break-words">{problem} {!run && !busy && known?.updates !== 'unsupported' && checkAgain}</p>
        </div>
      )}

      {cutOff && (
        <div role="status" data-testid="manage-cut-off" className="flex max-w-full items-start gap-2 text-sm max-lg:-mb-1 max-lg:-mt-1.5">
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

      {!run && look?.apps.phase === 'failed' && <Button variant="secondary" onClick={checkNow}>Try again</Button>}
      {showsApps && !known && area.rows.length === 0 && look?.apps.phase !== 'failed' && <AppsToCome />}

      {list && (
        <RunList
          name={run?.phase === 'ended' ? 'Results' : 'What will happen'}
          taken={problem ? 30 : 0}
          groups={list}
          rowOf={(app) => lastRows.current.find((row) => appKey(row) === app.key)}
          onRepeat={(group) => { if (phase === 'ended') allApps(); void repeat(group.apps.map(({ app }) => app.key)); }}
        />
      )}

      {showsApps && area.rows.length > 0 && (
        <>
          <div className="flex w-full items-center gap-2 lg:gap-3">
            <div className="relative w-[168px] shrink-0 lg:w-[220px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                type="search"
                aria-label="Find an app"
                placeholder="Find an app"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-10 rounded-full bg-foreground/[0.03] pl-10 pr-9 [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Clear the search"
                  className="absolute right-1.5 top-1/2 h-7 w-7 -translate-y-1/2 rounded-full text-muted-foreground"
                  onClick={(event) => {
                    setQuery('');
                    event.currentTarget.parentElement?.querySelector('input')?.focus();
                  }}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
            {view === 'list' && known && !bare ? <Chips filter={filter} counts={known.counts} onChoose={setFilter} /> : <span className="flex-1" />}
            <div role="group" aria-label="View" className="flex shrink-0 overflow-hidden rounded-full border border-border">
              <ViewButton name="Icons" on={view === 'icons'} onClick={() => setView('icons')}><LayoutGrid className="h-4 w-4" aria-hidden="true" /></ViewButton>
              <ViewButton name="List" on={view === 'list'} onClick={() => setView('list')}><List className="h-4 w-4" aria-hidden="true" /></ViewButton>
            </div>
          </div>

          {view === 'icons'
            ? <AppIcons taken={(canUpdate ? 24 : 0) + (problem ? 24 : 0) + (cutOff ? 24 : 0) + (showsOnlyHere ? 24 : 0) + (leftOut.length ? 26 : 0)} rows={area.rows} shown={area.visible} openKey={card?.key ?? null} onOpen={picking ? pick : openApp} picking={picking} run={runStates} />
            : area.groups.length > 0 && <AppList groups={area.groups} openKey={card?.key ?? null} onOpen={picking ? pick : openApp} picking={picking} run={runStates} />}

          {/* The list has a number at each group already. */}
          {view === 'icons' && known && !picking && !bare && <Numbers known={known} filter={filter} onChoose={setFilter} />}
        </>
      )}

      {picking && (
        <PickFoot
          count={offers.size}
          picked={picking.picked.size}
          onUpdate={() => update(picking.picked)}
          // The button goes away with its press, so the focus moves to the title.
          onPick={() => { setPicked(new Set(offers.keys())); title.current?.focus({ preventScroll: true }); }}
          onCancel={() => { setPicked(null); title.current?.focus({ preventScroll: true }); }}
        />
      )}
      {mayUpdate && !picking && (
        <UpdateFoot
          count={offers.size}
          onUpdate={() => update(offers.keys())}
          onPick={() => { setPicked(new Set()); setQuery(''); setFilter('all'); title.current?.focus({ preventScroll: true }); }}
        />
      )}
      {leftOut.length > 0 && <LeftOutLine groups={leftOut} />}
      {run && (
        <RunFoot
          apps={lastRows.current}
          run={run}
          windows={windows}
          now={now}
          onStart={() => { allApps(); void start(); }}
          onAgain={() => void prepare(run.chosen)}
          onStop={() => { void stop(); title.current?.focus({ preventScroll: true }); }}
          onSave={onSave}
          onClose={closeRun}
        />
      )}

      {known && !run && !picking && (
        <div className="flex flex-col items-center gap-2 text-sm">
          <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2">
            {!busy && (known.checkedAt || !problem) && (
              <p className="text-muted-foreground">{known.checkedAt && `Checked at ${clock(known.checkedAt, now)}. `}{!problem && checkAgain}</p>
            )}
            {saveSwitch && known.save !== 'none' && <DailyPanel {...saveSwitch} hasSave={known.save === 'compared' && !!known.keeping} onlyHere={onlyHere} onSave={onSave} />}
            {!saveSwitch && dailyCheck && save && (dailyCheck.on || known.save !== 'unreadable') && (
              <div className="flex items-center gap-2.5">
                <label htmlFor="manage-daily-check">{DAILY_CHECK_SWITCH}</label>
                <Switch id="manage-daily-check" checked={dailyCheck.on} disabled={dailyCheck.busy} onCheckedChange={dailyCheck.onChange} />
              </div>
            )}
          </div>
          {notLookedAt && <p data-testid="manage-not-looked-at" className="max-w-[720px] text-center text-[13px] text-muted-foreground">{asLine(notLookedAt)}</p>}
        </div>
      )}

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

function ViewButton({ name, on, onClick, children }: { name: string; on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <FilterChip
      pressed={on}
      onClick={onClick}
      className={cn('flex h-10 items-center gap-2 rounded-none px-3.5 text-sm lg:px-4', on ? 'bg-manage/[0.26] text-foreground' : 'text-muted-foreground hover:bg-foreground/[0.05]', FOCUS, 'focus-visible:ring-inset focus-visible:ring-offset-0')}
    >
      {children}
      <span className="sr-only lg:not-sr-only">{name}</span>
    </FilterChip>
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

/** What each mark means and how many apps have it. A press shows only these apps. */
function Numbers({ known: { counts, restartsUnsure }, filter, onChoose }: { known: Known; filter: Filter; onChoose: (filter: Filter) => void }) {
  const dot = 'h-3.5 w-3.5 shrink-0';
  const keys: Array<[Filter, number, string, ReactNode]> = [
    ['updates', counts.updates, 'can be updated', <span className={cn(dot, 'flex items-center justify-center rounded-full bg-manage-solid text-white')}><ArrowUp className="h-2.5 w-2.5" strokeWidth={3.5} /></span>],
    ['restart', counts.restart, restartsUnsure ? 'may need a restart' : counts.restart === 1 ? 'needs a restart' : 'need a restart', <span className={cn(dot, 'flex items-center justify-center rounded-full bg-manage-solid text-white')}><RotateCw className="h-2.5 w-2.5" strokeWidth={3.2} /></span>],
    ['cannot_start', counts.cannotStart, 'cannot be updated now', <span className={cn(dot, 'flex items-center justify-center rounded-full border border-manage text-manage')}><ArrowUp className="h-2.5 w-2.5" strokeWidth={3.5} /></span>],
    ['changed', counts.changed, 'changed', <span className={cn(dot, 'rounded-[4px] border-2 border-manage')} />],
    ['held', counts.held, counts.held === 1 ? 'stays on its version' : 'stay on their version', <span className={cn(dot, 'rounded-full border-2 border-manage')} />],
    ['same', counts.same, counts.same === 1 ? 'as you saved it' : 'as you saved them', <span className={cn(dot, 'rounded-[4px] bg-manage/70')} />],
    ['by_hand', counts.byHand, BY_HAND_COUNT, <Hand className={cn(dot, 'text-muted-foreground')} />],
    ['unchecked', counts.unchecked, 'not checked', <CircleHelp className={cn(dot, 'text-muted-foreground')} />],
  ];
  const some = keys.filter(([, count]) => count > 0);
  if (some.length === 0) return null;
  return (
    <div role="group" aria-label="How many" className="flex flex-wrap justify-center gap-x-1 lg:w-max lg:max-w-[calc(100vw-48px)]">
      {some.map(([id, count, text, mark]) => {
        const on = filter === id;
        return (
          <FilterChip
            key={id}
            pressed={on}
            onClick={() => onChoose(on ? 'all' : id)}
            className={cn('flex h-7 items-center gap-1.5 rounded-full px-1.5 text-[13px] lg:h-8 lg:px-2 lg:text-sm', on ? 'bg-manage/[0.18]' : 'hover:bg-foreground/[0.06]', FOCUS)}
          >
            <span aria-hidden="true" className="flex">{mark}</span>
            <span><b className="font-semibold tabular-nums">{count}</b> {text}</span>
          </FilterChip>
        );
      })}
    </div>
  );
}
