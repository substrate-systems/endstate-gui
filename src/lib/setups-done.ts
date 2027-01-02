/**
 * The setups that this app ran, for the history. They come from the files that the app writes after each run, so nothing
 * here asks the engine, and nothing says how the computer is now.
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AdditionRow, ApplyAction, ConfigResolution, PortableSettingResult } from '../types';
import { cameIn } from './additions';
import type { AppEvent } from './apply-utils';
import { countRestoreOutcomes } from './restore-activity';
import { noteLockedFile, readableCopies } from './opened-saves';
import { createRunBundle, loadRunSummaries, writeSummary, type RunSummary, type SavedRuns } from './run-artifacts';
import type { RevertResult } from './run-undo';
import { plainPaths } from './undo-refusal';
import type { SetupUndo } from './undo-result';

/** The history lists more than the page with the last runs, because previews and saves are runs too. */
const MOST = 500;

/** What of a setup can go back now: all of it, its settings alone, or nothing. */
export type TakesBack = 'run' | 'settings' | null;

export interface SetupDone {
  /** The folder of the run. */
  id: string;
  /** What the undo commands of the engine call the run. */
  runId?: string;
  name?: string;
  at: string;
  /** The apps that it installed. Absent when an older Endstate wrote the file, which kept only their number. */
  apps?: Array<{ name: string; ref?: string; source?: string }>;
  installed: number;
  /** The extensions and tools that it added. Absent when there were none. */
  additions?: RunSummary['additions'];
  /** Whether it brought settings. Absent when nobody knows, and when an older Endstate wrote the file. */
  restored?: boolean;
  /** The apps whose settings came. */
  settingsOf: string[];
  /** Nobody saw its end. */
  unfinished?: boolean;
  /** The save that it was from. */
  profilePath?: string;
  /** The file with the password that the save came from. */
  lockedPath?: string;
  /** Whether that file is still there. The app looks only for a setup whose end nobody saw. */
  saveIsThere?: boolean;
  undone?: SetupUndo['undone'];
  undoneAs?: SetupUndo['as'];
  undoneLeft?: SetupUndo['left'];
}

interface RunSaid {
  rows: readonly ApplyAction[];
  events: readonly AppEvent[];
  resolutions?: readonly ConfigResolution[];
  settings?: readonly PortableSettingResult[];
  additions?: readonly AdditionRow[];
  modules?: ReadonlyArray<{ id: string; displayName?: string }>;
  /** The settings were on, and the run ended without an answer about them. */
  settingsUnsaid?: boolean;
}

const WROTE_NOTHING: ReadonlySet<AppEvent['restoreStatus']> = new Set(['skipped_missing_source', 'skipped_up_to_date']);

/** What the history needs of a run, in the words of its file. */
export function setupRecord({ rows, events, resolutions = [], settings = [], additions, modules = [], settingsUnsaid = false }: RunSaid): Pick<RunSummary, 'apps' | 'additions' | 'restored' | 'settingsOf' | 'settingPlaces' | 'unwritten' | 'homeManager'> {
  const came = [
    ...events.flatMap(({ kind, restoreStatus, module }) => (kind === 'restore' && restoreStatus === 'restored' ? [module] : [])),
    // A restore that could not take back a part has written something too.
    ...resolutions.flatMap(({ status, cameInPart, moduleId }) => (status === 'restored' || status === 'rollback_failed' || cameInPart ? [moduleId] : [])),
    ...settings.flatMap(({ status, moduleId }) => (status === 'applied' ? [moduleId] : [])),
  ];
  const names = modules.flatMap(({ id, displayName }) => (displayName && came.includes(id) ? [displayName] : []));
  const settingPlaces = modules.flatMap(({ id, displayName }) => {
    const paths = [...new Set(events.flatMap(({ kind, module, target }) => (kind === 'restore' && module === id && target ? [target] : [])))];
    return displayName && paths.length > 0 ? [{ app: displayName, paths }] : [];
  });
  const unwritten = [...new Set(events.flatMap(({ kind, restoreStatus, target }) => (kind === 'restore' && target && WROTE_NOTHING.has(restoreStatus) ? [target] : [])))]
    .filter((path) => !events.some(({ kind, restoreStatus, target }) => kind === 'restore' && target === path && !WROTE_NOTHING.has(restoreStatus)));
  const added = cameIn(additions);
  return {
    ...(added.length > 0 ? { additions: added.map(({ kind, name }) => ({ kind, name })) } : {}),
    apps: rows.filter(({ status, addedOnFailure, standsFor }) => !standsFor && (status === 'installed' || addedOnFailure))
      .map(({ name, id, ref, driver, source }) => ({ name: name || id, ...(ref ? { ref } : {}), ...(source || driver ? { source: source || driver } : {}) })),
    restored: came.length > 0 || countRestoreOutcomes(events).restored > 0 || (settingsUnsaid ? undefined : false),
    settingsOf: [...new Set(names)],
    ...(settingPlaces.length > 0 ? { settingPlaces } : {}),
    ...(unwritten.length > 0 ? { unwritten } : {}),
    ...(events.some(({ kind }) => kind === 'home-manager') ? { homeManager: true } : {}),
  };
}

/** A try changed nothing. A file of an older Endstate does not say so, but then the engine gave the run no name. */
const wasReal = ({ mode, dryRun, stateRunId }: RunSummary) => mode === 'apply' && !(dryRun ?? !stateRunId);

const setupOf = (id: string, { stateRunId, profileName, profilePath, lockedPath, timestamp, counts, apps, additions, restored, settingsOf = [], unfinished, undone, undoneAs, undoneLeft }: RunSummary): SetupDone =>
  ({ id, runId: stateRunId, name: profileName, profilePath, lockedPath, at: timestamp, apps, additions, installed: apps?.length ?? counts?.installed ?? 0, restored, settingsOf, unfinished, undone, undoneAs, undoneLeft });

/**
 * The runs of the ordinary folder, and of each readable save that a setup used: its runs lie beside it. A folder of a
 * save that cannot be read hides none of the others.
 */
export async function loadSetupRuns(profilesDirectory: string, limit?: number): Promise<SavedRuns['runs']> {
  const own = (await loadRunSummaries(profilesDirectory, limit)).runs;
  const beside = await Promise.all(readableCopies().map((folder) => loadRunSummaries(folder, limit).then(({ runs }) => runs, (err) => {
    console.warn('[setups] The runs beside a readable save could not be read:', err);
    return [];
  })));
  const all = new Map([...beside.flat(), ...own].map((run) => [run.bundle.runId, run]));
  for (const { summary: { profilePath, lockedPath } } of all.values()) if (profilePath && lockedPath) noteLockedFile(profilePath, lockedPath);
  return [...all.values()].sort((a, b) => new Date(b.summary.timestamp).getTime() - new Date(a.summary.timestamp).getTime());
}

/** Before a readable save goes: what the history says of its setups stays. The logs go with the save. */
export async function keepSetupsOf(folder: string, profilesDirectory: string): Promise<void> {
  for (const { bundle, summary } of (await loadRunSummaries(folder, MOST)).runs) {
    if (!wasReal(summary)) continue;
    const kept = await createRunBundle(profilesDirectory, bundle.runId);
    if (kept) await writeSummary(kept, { ...summary, artifactPaths: undefined });
  }
}

/**
 * Whether a setup from this readable save had settings of Home Manager, or can have had them because nobody saw its end.
 * A later save of this computer can need the copy then.
 */
export async function mayUseHomeManager(folder: string): Promise<boolean> {
  const real = (await loadRunSummaries(folder, MOST)).runs.filter(({ summary }) => wasReal(summary));
  return real.length === 0 || real.some(({ summary }) => summary.homeManager || summary.unfinished);
}

/** The newest first. It throws when the folder with the runs cannot be read. */
export async function readSetups(profilesDirectory: string): Promise<SetupDone[]> {
  const runs = await loadSetupRuns(profilesDirectory, MOST);
  return runs.filter(({ summary }) => wasReal(summary)).map(({ bundle, summary }) => setupOf(bundle.runId, summary));
}

/** The last setup, when nobody saw its end and nothing of it went back. */
export async function readCutOff(profilesDirectory: string): Promise<SetupDone | null> {
  const runs = await loadSetupRuns(profilesDirectory);
  const last = runs.find(({ summary }) => wasReal(summary));
  return last?.summary.unfinished && !last.summary.undone && !last.summary.undoneAs ? setupOf(last.bundle.runId, last.summary) : null;
}

/** One undo after another. What stayed in a part that is closed stays, and a part that went back is not nothing. */
function together(before: RunSummary, { undone, as, left }: SetupUndo): Pick<RunSummary, 'undone' | 'undoneAs' | 'undoneLeft'> {
  const had = before.undone || before.undoneAs;
  return {
    undone: undone && before.undone && before.undone !== undone ? 'all' : undone ?? before.undone,
    undoneAs: (before.undone || (had && as === 'nothing')) && before.undoneAs !== as ? 'partly' : as,
    undoneLeft: left ?? before.undoneLeft,
  };
}

/** Writes down that a setup went back, so that the history can say it. The undo itself is done, whatever comes of this. */
export async function noteUndone(profilesDirectory: string, runId: string, undo: SetupUndo): Promise<void> {
  try {
    const runs = await loadSetupRuns(profilesDirectory, MOST);
    const run = runs.find(({ summary }) => summary.stateRunId === runId);
    if (run) await writeSummary(run.bundle, { ...run.summary, ...together(run.summary, undo) });
  } catch (err) {
    console.error('[setups] Could not note an undo:', err);
  }
}

/** One place, however it is written. On Windows, large and small letters are the same, in a path and in the registry. */
const placeKey = (path: string) => {
  const plain = plainPaths(path);
  return /^([a-z]:|[\\/]{2}|hk[a-z_]+:?\\)/i.test(plain) ? plain.replace(/\\/g, '/').toLowerCase() : plain;
};

/** The answer of `revert` with the app of each setting, and whether the setup wrote it, as far as the files of the setups have it. Without them it stays as it is. */
export async function withApps(profilesDirectory: () => Promise<string>, answer: RevertResult): Promise<RevertResult> {
  const results = answer.success ? answer.envelope.data.results : undefined;
  if (!answer.success || !results?.length) return answer;
  try {
    const runs = await loadSetupRuns(await profilesDirectory(), MOST);
    // The newest one has the last word.
    const apps = new Map([...runs].reverse().flatMap(({ summary }) => (summary.settingPlaces ?? []).flatMap(({ app, paths }) => paths.map((path) => [placeKey(path), app] as const))));
    // Another setup can have written what this one did not.
    const undone = answer.envelope.data.revertedRestoreRunId;
    const unwritten = new Set(runs.find(({ summary }) => !!undone && summary.stateRunId === undone)?.summary.unwritten?.map(placeKey));
    const named = results.map((item) => ({ ...item, app: apps.get(placeKey(item.targetPath)), ...(unwritten.has(placeKey(item.targetPath)) ? { unwritten: true } : {}) }));
    return { ...answer, envelope: { ...answer.envelope, data: { ...answer.envelope.data, results: named } } };
  } catch (err) {
    console.error('[setups] Could not name the apps of an undo:', err);
    return answer;
  }
}

/** Whether apps and settings of this setup can still go back, as far as its file says. */
const isLeft = ({ apps, additions, restored, undone }: SetupDone) => ({
  apps: undone !== 'all' && undone !== 'apps' && (!apps || apps.length > 0 || !!additions?.length),
  settings: undone !== 'all' && undone !== 'settings' && restored !== false,
});

/** What an undo of this setup takes back. The engine has the last word when a person asks for it. */
export function takesBack(setup: SetupDone, canRemoveApps: boolean): TakesBack {
  const left = isLeft(setup);
  if (!setup.runId) return null;
  if (canRemoveApps && left.apps) return 'run';
  // Nobody offers an undo of settings that may not have come.
  return left.settings && setup.restored ? (canRemoveApps ? 'run' : 'settings') : null;
}

/** It left the computer as it was, such as another try of a setup that was done already. */
export const changedNothing = ({ apps, additions, installed, restored, undone }: SetupDone) => !!apps && installed === 0 && !additions?.length && restored === false && !undone;

/** The save can bring the rest of it. */
export const canOpenAgain = ({ unfinished, undone, undoneAs }: SetupDone) => !!unfinished && !undone && !undoneAs;

/** What went back of it, for the line below its title. */
export function undoneNote(setup: SetupDone): string | null {
  const { undone, undoneAs } = setup;
  if (undoneAs) return undoneAs === 'nothing' ? 'nothing was undone' : 'partly undone';
  if (!undone) return null;
  const left = isLeft(setup);
  return undone === 'settings' && left.apps ? 'settings undone' : undone === 'apps' && left.settings && setup.restored ? 'apps undone' : 'undone';
}

/** What the history needs of the app around it. */
export interface SetupHistory {
  read: () => Promise<SetupDone[]>;
  canRemoveApps: boolean;
  /** Something changes the computer now, so nothing can go back. */
  isBusy: boolean;
  /** Opens the undo of this one setup. */
  onUndo: (setup: SetupDone) => void;
  onSetUp: () => void;
  /** Opens the save of this setup once more, or the page where the person chooses it when the file is not there. */
  onOpenAgain: (setup: SetupDone) => void;
  /** The setup that the person came from, by its run. */
  runId?: string;
}

/** The history is a part of Manage, which knows nothing of setups. */
export const SetupHistoryContext = createContext<SetupHistory | null>(null);

export type SetupsShown = { phase: 'reading' } | { phase: 'read'; setups: SetupDone[] } | { phase: 'failed' };

/** The setups while the history is open, and a way to read them again. */
export function useSetups(): { shown: SetupsShown; readAgain: () => void } {
  const read = useContext(SetupHistoryContext)?.read;
  const [shown, setShown] = useState<SetupsShown>(read ? { phase: 'reading' } : { phase: 'read', setups: [] });
  const [times, setTimes] = useState(0);
  useEffect(() => {
    if (!read) return;
    let wanted = true;
    read().then(
      (setups) => { if (wanted) setShown({ phase: 'read', setups }); },
      (err) => {
        console.error('[setups]', err);
        if (wanted) setShown({ phase: 'failed' });
      },
    );
    return () => { wanted = false; };
  }, [read, times]);
  return { shown, readAgain: useCallback(() => setTimes((now) => now + 1), []) };
}
