/**
 * One run of `install-updates`: the preview, the run with the questions of the system, and the results.
 *
 * What the person chose goes to the engine as a file, so nothing else is updated. The events say where the
 * run is, and the answer gives the results. Leaving the screen does not stop the run.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../settings';
import { appKey } from './answer-shape';
import { askEngine, EngineSaidNo, problemOf, waitOf, type LongInstaller, type Problem, type Wait } from './ask-engine';
import type { OfferedUpdate } from './manage-answer';
import { withRepeat } from './run-save';
import { oneLine } from './setup-text';
import type { StreamingEvent } from './streaming-events';
import { ensureDirectory, invoke } from './tauri-bridge';
import { knowsEnd, mayRepeat, parseInstallUpdates, type AlsoChanged, type RunAnswer, type RunApp } from './update-answer';

/** What the engine said last about one app. */
interface Said {
  status: string;
  reason?: string;
  message?: string;
  rebootRequired?: boolean;
  newVersionPresent?: boolean;
  checkApp?: boolean;
}

/** Where a run is, from its events. */
export interface RunProgress {
  /** The apps of this run, in the order of the engine. */
  apps: RunApp[];
  said: Record<string, Said>;
  /** The app that is updated now. */
  current?: string;
  /**
   * The work on the current app can open a window of the system. No event says when the person answers it,
   * so this holds until the app ends.
   */
  mayAsk?: boolean;
  /** The installer of the current app runs for so long that the engine says so. */
  installer?: LongInstaller;
  /** The last event has a word that this app does not know, so nobody can say what the engine does now. */
  unsure?: boolean;
  /** Another run of Endstate uses the package managers. */
  waiting?: Wait;
  /** The person wants no further app. `not_told`: the engine does not know it yet. */
  stop?: 'told' | 'not_told';
}

export type UpdateRun =
  | { phase: 'preparing'; chosen: OfferedUpdate[] }
  | { phase: 'listed'; chosen: OfferedUpdate[]; plan: RunAnswer }
  | { phase: 'running'; chosen: OfferedUpdate[]; progress: RunProgress }
  /**
   * The record of the run, which nothing changes after it. `problem`: the last run gave no answer. An app that no
   * event ended then has the status `unknown`.
   */
  | { phase: 'ended'; chosen: OfferedUpdate[]; results: RunApp[]; alsoChanged: AlsoChanged[]; problem?: Problem }
  /** Nothing was started. */
  | { phase: 'failed'; chosen: OfferedUpdate[]; problem: Problem };

/** How long the app waits before it tries again to tell the engine about a stop. */
const TELL_AGAIN = 1000;

let files = 0;

/** A new path for a file that only this run uses. */
async function pathFor(name: string): Promise<string> {
  const folder = await invoke<string>('get_capture_cache_directory');
  await ensureDirectory(folder);
  const separator = folder.includes('\\') ? '\\' : '/';
  return `${folder}${separator}${name}-${Date.now()}-${++files}.json`;
}

const remove = (path: string) => { void invoke('delete_file_silent', { path }).catch(() => {}); };

/** Runs the engine with a file of these updates, as the engine sent them. */
async function withFile<T>(rows: OfferedUpdate[], run: (path: string) => Promise<T>): Promise<T> {
  const path = await pathFor('updates');
  try {
    await invoke('write_text_file', { path, content: JSON.stringify({ updates: rows.map((row) => row.sent) }) });
    return await run(path);
  } finally {
    remove(path);
  }
}

/** What an event says about the run. The event after a wait for the package managers ends it. */
export function follow(before: RunProgress, event: StreamingEvent): RunProgress {
  const progress = before.waiting && event.event !== 'phase' ? { ...before, waiting: undefined } : before;
  if (event.event === 'waiting') {
    const apps = (event.items ?? []).map((item) => appKey({ source: item.driver, ref: item.id }));
    const about = progress.apps.find((app) => apps.includes(app.key));
    switch (event.for) {
      case 'permission': return about ? { ...progress, current: about.key, mayAsk: true, installer: undefined, unsure: undefined } : progress;
      case 'installer': return about ? { ...progress, current: about.key, installer: { source: about.source, name: about.name, since: event.since }, unsure: undefined } : progress;
      case 'package-managers': return { ...progress, waiting: waitOf(event) };
      default: return progress;
    }
  }
  if (event.event !== 'item') return progress;

  const key = appKey({ source: event.driver, ref: event.id });
  // `to_update` is the word of a preview, and says nothing about a run.
  if (event.status === 'to_update' || !progress.apps.some((app) => app.key === key)) return progress;
  const end: Said = {
    status: event.status, reason: event.reason || undefined, message: oneLine(event.message) || undefined,
    rebootRequired: event.rebootRequired === true, newVersionPresent: event.newVersionPresent === true, checkApp: event.checkApp === true || undefined,
  };
  const said = { ...progress.said, [key]: end };
  if (event.status !== 'updating') {
    return { ...progress, said, current: undefined, mayAsk: undefined, installer: undefined, unsure: !knowsEnd(event.status) || undefined };
  }
  // A window can open long after the work on its app began, so only the end of the app ends the question.
  if (progress.current === key) return { ...progress, said };
  return { ...progress, said, current: key, mayAsk: undefined, installer: undefined, unsure: undefined };
}

const hasEnded = (said: Said | undefined): said is Said => said !== undefined && said.status !== 'updating';

/** How many apps of the run have no end yet. */
export const leftIn = ({ apps, said }: RunProgress): number => apps.filter((app) => !hasEnded(said[app.key])).length;

/** An app without a row in the answer. Nothing that the preview or an earlier run said of it may stay in this one. */
const unanswered = ({ key, source, ref, name, version, available, newest }: RunApp) =>
  ({ key, source, ref, name, version, available, newest, rebootRequired: false, canRetry: false });

/** What became of each app: what the answer says, and for an app that it does not have the last event. */
export function resultsOf({ apps, said }: RunProgress, answer?: RunAnswer): RunApp[] {
  const answered = new Map(answer?.apps.map((app) => [app.key, app]));
  const lost = (app: RunApp): RunApp => {
    const last = said[app.key];
    const end: Said = hasEnded(last) ? last : { status: 'unknown' };
    return { ...unanswered(app), ...end, rebootRequired: end.rebootRequired === true, onlyEvent: true };
  };
  return apps.map((app) => answered.get(app.key) ?? lost(app));
}

interface LiveRun {
  /** The person wants no further app. */
  stopped: boolean;
  /** Absent until the app has a path for the file that tells the engine to stop. */
  stopFile?: string;
}

export function useUpdateRun(settings: AppSettings) {
  const [run, setRun] = useState<UpdateRun | null>(null);
  const now = useRef({ settings, run });
  now.current = { settings, run };
  /** Counts what the person asked for. A preview that comes after the next wish is too late. */
  const wish = useRef(0);
  /** The run that goes on now. */
  const live = useRef<LiveRun | null>(null);
  // Before the engine knows of the run, a screen that broke must not let it begin.
  useEffect(() => () => { if (live.current) live.current.stopped = true; }, []);

  /** Asks what a run with these updates would do. */
  const prepare = useCallback(async (chosen: OfferedUpdate[]) => {
    if (live.current || chosen.length === 0) return;
    const mine = ++wish.current;
    const show = (run: UpdateRun) => { if (wish.current === mine) setRun(run); };
    show({ phase: 'preparing', chosen });
    try {
      const plan = await withFile(chosen, (path) =>
        askEngine(now.current.settings, 'install-updates', ['--from', path, '--dry-run'], (data) => parseInstallUpdates(data, true)));
      show({ phase: 'listed', chosen, plan });
    } catch (err) {
      show({ phase: 'failed', chosen, problem: problemOf(err) });
    }
  }, []);

  /** Updates these apps. `before` has the results of an earlier run, which stay for all other apps. */
  const launch = useCallback(async (chosen: OfferedUpdate[], apps: RunApp[], before?: Extract<UpdateRun, { phase: 'ended' }>) => {
    if (live.current || apps.length === 0) return;
    const mine: LiveRun = { stopped: false };
    live.current = mine;
    const keys = new Set(apps.map((app) => app.key));
    const rows = chosen.filter((row) => keys.has(appKey(row)));
    let progress: RunProgress = { apps, said: {} };
    setRun({ phase: 'running', chosen, progress });
    let asked = false;
    let began = false;
    const end = (results: RunApp[], answer?: RunAnswer, problem?: Problem) => {
      const { apps, alsoChanged } = withRepeat(before && { apps: before.results, alsoChanged: before.alsoChanged }, { apps: results, alsoChanged: answer?.alsoChanged ?? [] });
      setRun({ phase: 'ended', chosen, results: apps, alsoChanged, problem });
    };
    try {
      const stopFile = await pathFor('stop');
      mine.stopFile = stopFile;
      try {
        const answer = await withFile(rows, async (path) => {
          if (mine.stopped) return null;
          asked = true;
          return askEngine(now.current.settings, 'install-updates', ['--from', path, '--stop-file', stopFile], (data) => parseInstallUpdates(data, false), (event) => {
            if (event.event === 'item') began = true;
            const next = progress = follow(progress, event);
            setRun((run) => (run?.phase === 'running' ? { ...run, progress: { ...next, stop: run.progress.stop } } : run));
          }, { anyItemStatus: true });
        });
        if (answer) end(resultsOf(progress, answer), answer);
        // The person stopped before the engine knew of the run.
        else end(apps.map((app) => ({ ...unanswered(app), status: 'not_started', reason: 'stopped', canRetry: true })));
      } finally {
        remove(stopFile);
      }
    } catch (err) {
      const problem = problemOf(err);
      // The engine says no before it starts anything. Without its word, or after the first app, nobody knows.
      if (began || (asked && !(err instanceof EngineSaidNo))) end(resultsOf(progress), undefined, problem);
      else if (before) end([], undefined, problem);
      else setRun({ phase: 'failed', chosen, problem });
    } finally {
      live.current = null;
    }
  }, []);

  /** Updates the apps of the preview that the engine can update, and no other one. `only`: the ones of them that the person wants now. */
  const start = useCallback(async (only?: readonly string[]) => {
    const { run } = now.current;
    if (run?.phase === 'listed') return launch(run.chosen, run.plan.apps.filter((app) => app.status === 'to_update' && (!only || only.includes(app.key))));
  }, [launch]);

  /** Looks again at a preview, or repeats those of these results that a press can repeat. */
  const repeat = useCallback(async (keys: string[]) => {
    const { run } = now.current;
    if (run?.phase === 'listed') return prepare(run.chosen);
    if (run?.phase === 'ended') return launch(run.chosen, run.results.filter((app) => keys.includes(app.key) && mayRepeat(app)), run);
  }, [prepare, launch]);

  /** Starts no further app. The app that is updated now ends as usual. */
  const stop = useCallback(async () => {
    const mine = live.current;
    if (!mine || mine.stopped) return;
    mine.stopped = true;
    const mark = (stop: RunProgress['stop']) => setRun((run) => (run?.phase === 'running' ? { ...run, progress: { ...run.progress, stop } } : run));
    mark('told');
    // Without the path, the run has not asked the engine yet, and it looks at `stopped` before it does.
    while (mine.stopFile && live.current === mine) {
      try {
        await invoke('write_text_file', { path: mine.stopFile, content: '' });
        if (live.current === mine) mark('told');
        else remove(mine.stopFile);
        return;
      } catch (err) {
        console.error('[updates] stop', err);
        if (live.current === mine) mark('not_told');
        await new Promise((resolve) => setTimeout(resolve, TELL_AGAIN));
      }
    }
  }, []);

  /** Leaves the preview or the results. A run goes on. */
  const close = useCallback(() => {
    if (live.current) return;
    wish.current++;
    setRun(null);
  }, []);

  return { run, prepare, start, repeat, stop, close };
}
