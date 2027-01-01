/**
 * The setups that this app ran, for the history. They come from the files that the app writes after each run, so nothing
 * here asks the engine, and nothing says how the computer is now.
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ApplyAction, ConfigResolution, PortableSettingResult } from '../types';
import type { AppEvent } from './apply-utils';
import { countRestoreOutcomes } from './restore-activity';
import { loadRunSummaries, writeSummary, type RunSummary } from './run-artifacts';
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
  /** Whether it brought settings. Absent when an older Endstate wrote the file. */
  restored?: boolean;
  /** The apps whose settings came. */
  settingsOf: string[];
  undone?: SetupUndo['undone'];
  undoneAs?: SetupUndo['as'];
}

interface RunSaid {
  rows: readonly ApplyAction[];
  events: readonly AppEvent[];
  resolutions?: readonly ConfigResolution[];
  settings?: readonly PortableSettingResult[];
  modules?: ReadonlyArray<{ id: string; displayName?: string }>;
}

/** What the history needs of a run, in the words of its file. */
export function setupRecord({ rows, events, resolutions = [], settings = [], modules = [] }: RunSaid): Pick<RunSummary, 'apps' | 'restored' | 'settingsOf'> {
  const came = [
    ...events.flatMap(({ kind, restoreStatus, module }) => (kind === 'restore' && restoreStatus === 'restored' ? [module] : [])),
    // A restore that could not take back a part has written something too.
    ...resolutions.flatMap(({ status, cameInPart, moduleId }) => (status === 'restored' || status === 'rollback_failed' || cameInPart ? [moduleId] : [])),
    ...settings.flatMap(({ status, moduleId }) => (status === 'applied' ? [moduleId] : [])),
  ];
  const names = modules.flatMap(({ id, displayName }) => (displayName && came.includes(id) ? [displayName] : []));
  return {
    apps: rows.filter(({ status, addedOnFailure, standsFor }) => !standsFor && (status === 'installed' || addedOnFailure))
      .map(({ name, id, ref, driver, source }) => ({ name: name || id, ...(ref ? { ref } : {}), ...(source || driver ? { source: source || driver } : {}) })),
    restored: came.length > 0 || countRestoreOutcomes(events).restored > 0,
    settingsOf: [...new Set(names)],
  };
}

/** A try changed nothing. A file of an older Endstate does not say so, but then the engine gave the run no name. */
const wasReal = ({ mode, dryRun, stateRunId }: RunSummary) => mode === 'apply' && !(dryRun ?? !stateRunId);

const setupOf = (id: string, { stateRunId, profileName, timestamp, counts, apps, restored, settingsOf = [], undone, undoneAs }: RunSummary): SetupDone =>
  ({ id, runId: stateRunId, name: profileName, at: timestamp, apps, installed: apps?.length ?? counts?.installed ?? 0, restored, settingsOf, undone, undoneAs });

/** The newest first. It throws when the folder with the runs cannot be read. */
export async function readSetups(profilesDirectory: string): Promise<SetupDone[]> {
  const { runs } = await loadRunSummaries(profilesDirectory, MOST);
  return runs.filter(({ summary }) => wasReal(summary)).map(({ bundle, summary }) => setupOf(bundle.runId, summary));
}

/** One undo after another. What stayed in a part that is closed stays, and a part that went back is not nothing. */
function together(before: RunSummary, { undone, as }: SetupUndo): Pick<RunSummary, 'undone' | 'undoneAs'> {
  const had = before.undone || before.undoneAs;
  return {
    undone: undone && before.undone && before.undone !== undone ? 'all' : undone ?? before.undone,
    undoneAs: (before.undone || (had && as === 'nothing')) && before.undoneAs !== as ? 'partly' : as,
  };
}

/** Writes down that a setup went back, so that the history can say it. The undo itself is done, whatever comes of this. */
export async function noteUndone(profilesDirectory: string, runId: string, undo: SetupUndo): Promise<void> {
  try {
    const { runs } = await loadRunSummaries(profilesDirectory, MOST);
    const run = runs.find(({ summary }) => summary.stateRunId === runId);
    if (run) await writeSummary(run.bundle, { ...run.summary, ...together(run.summary, undo) });
  } catch (err) {
    console.error('[setups] Could not note an undo:', err);
  }
}

/** Whether apps and settings of this setup can still go back, as far as its file says. */
const isLeft = ({ apps, restored, undone }: SetupDone) => ({
  apps: undone !== 'all' && undone !== 'apps' && (!apps || apps.length > 0),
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
