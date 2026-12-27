/**
 * The look at this computer: `scan`, and then `updates`. An engine that keeps saves first says which save to
 * compare with, and puts what changed into the save in between.
 *
 * It starts when a person opens the screen or asks again, and when the computer or its save changed while
 * the screen is open. Leaving the screen does not stop it, and coming back while it runs starts no second one.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppSettings } from '../settings';
import { askEngine, EngineSaidNo, problemOf, waitOf, type LongInstaller, type Wait } from './ask-engine';
import { computerState, useComputerState } from './computer-state';
import type { LastUpdateCheck } from './last-update-check';
import { parseScan, parseUpdates, type ScanAnswer } from './manage-answer';
import { whatIsKnown, type KeptSaves, type LookForUpdates } from './manage-known';
import { oneLine } from './setup-text';
import { listSaves, refreshSave } from './use-saves';

export type LookAtApps =
  | { phase: 'scanning'; waiting?: Wait }
  | { phase: 'failed'; message: string; installer?: LongInstaller }
  /** `saveError` says why the apps were not compared with the save. */
  | { phase: 'answered'; answer: ScanAnswer; saveError?: string };

export interface Look {
  /** What the engine said about the saves that it keeps. Absent for an engine that keeps none. */
  kept?: KeptSaves;
  /** The save that the apps are compared with, or '' without one. */
  save: string;
  /** What the look belongs to: the save, and the state of the computer when the look began. */
  of: string;
  /** When the look began. */
  at: string;
  apps: LookAtApps;
  updates: LookForUpdates;
}

/** How often a look for updates starts again after another command stopped it. */
const STARTS_AGAIN = 3;

const LOOKING: LookForUpdates = { phase: 'looking' };

interface ManageLookInput {
  settings: AppSettings;
  /** Whether the engine reports `commands.updates`. */
  canLookForUpdates: boolean;
  /** Whether the engine reports `commands.saves`. It then knows the save to compare with. */
  keepsSaves: boolean;
  /** The last save of this computer, or '' without one. */
  save: string;
  /** Changes when another save took the place of the last one under the same path. Null while nobody knows it. */
  saveMark: string | null;
  linux: boolean;
  open: boolean;
  /** `null` when the number that this look gave no longer holds. */
  onChecked: (check: LastUpdateCheck | null) => void;
}

type OnWait = (wait: Wait) => void;

/** `onWait` is called while another run of Endstate uses the package managers. */
const ask = <T,>(settings: AppSettings, command: 'scan' | 'updates', args: string[], parse: (data: unknown) => T, onWait: OnWait) =>
  askEngine(settings, command, args, parse, (event) => { if (event.event === 'waiting') onWait(waitOf(event)); });

export function useManageLook(input: ManageLookInput) {
  const [{ look, last }, setLooks] = useState<{ look: Look | null; last: Look | null }>({ look: null, last: null });
  const state = useComputerState();
  // The first mark that arrives says which save it is. Only a later one says that it is another save.
  const saves = useRef({ mark: input.saveMark, others: 0 });
  if (input.saveMark !== null && input.saveMark !== saves.current.mark) {
    saves.current = { mark: input.saveMark, others: saves.current.others + (saves.current.mark === null ? 0 : 1) };
  }
  const now = useRef(input);
  now.current = input;
  // The store itself, because a command can begin between two renders.
  const subjectNow = useRef(() => JSON.stringify([now.current.save, saves.current.others, computerState().changes])).current;
  const subject = subjectNow();
  const running = useRef(false);

  const lookAgain = useCallback(async () => {
    // A command that changes the computer has the package managers now. The look comes after it.
    if (running.current || computerState().underWay > 0) return;
    running.current = true;
    const of = subjectNow();
    const { settings, canLookForUpdates, keepsSaves } = now.current;
    let { save } = now.current;
    const at = new Date().toISOString();
    const set = (more: Partial<Look>) => setLooks((looks) => ({ ...looks, look: { ...looks.look!, ...more } }));
    setLooks((looks) => ({
      // The apps of the last look stay on the screen, unless they belong to another save or an older state.
      last: looks.look?.apps.phase === 'answered' && looks.look.of === of ? looks.look : null,
      look: { save, of, at, apps: { phase: 'scanning' }, updates: LOOKING },
    }));

    try {
      let kept = keepsSaves ? await keptSaves(settings) : undefined;
      if (kept?.problem) save = '';
      else if (kept?.list?.compareWith) save = kept.list.compareWith.file;
      set({ kept, save });
      const scanned = await scan(settings, save, (waiting) => set({ apps: { phase: 'scanning', waiting } }));
      // Without the list nobody knows the save to compare with.
      const apps = scanned.phase === 'answered' && kept?.problem ? { ...scanned, saveError: kept.problem.message } : scanned;
      set({ apps });
      // A command changed the computer or the save meanwhile. The next look scans again.
      if (apps.phase !== 'answered' || subjectNow() !== of) return;
      if (kept?.list?.newest) {
        kept = await saveByItself(settings, kept);
        set({ kept });
        if (subjectNow() !== of) return;
      }
      if (!canLookForUpdates) return set({ updates: { phase: 'unsupported' } });

      for (let starts = 0; ; starts++) {
        set({ updates: LOOKING });
        const updates = await lookForUpdates(settings, (waiting) => set({ updates: { phase: 'looking', waiting } }));
        const failed = updates.phase === 'answered' ? updates.answer.sources.filter((source) => source.status === 'failed') : [];
        // Another command needed the package managers. A new look waits in line behind it.
        if (failed.some((source) => source.reason === 'stopped') && now.current.open && subjectNow() === of && starts < STARTS_AGAIN) continue;
        return set({ updates });
      }
    } finally {
      running.current = false;
      if (now.current.open && subjectNow() !== of) void lookAgain();
    }
  }, [subjectNow]);

  useEffect(() => {
    if (input.open) void lookAgain();
  }, [input.open, subject, lookAgain]);

  // A look is about one save and one state of the computer. When one of them is another, nobody sees the look again.
  const current = (one: Look | null) => (one?.of === subject ? one : null);
  const newest = current(look);

  const { linux } = input;
  const found = useMemo(() => newest && numberIn(newest, linux, state.at), [newest, linux, state.at]);
  const [checkedAt, count] = [found?.checkedAt, found?.count];
  const told = useRef<Look | null>(null);
  useEffect(() => {
    if (checkedAt !== undefined && count !== undefined) {
      told.current = newest;
      now.current.onChecked({ checkedAt, count });
    } else if (newest && told.current === newest) {
      now.current.onChecked(null);
    }
  }, [checkedAt, count, newest]);

  return { look: newest, last: current(last), lookAgain, changedAt: state.at, held: state.underWay > 0 };
}

/** The number for the start screen, or null when the look says none. No update while a source failed is no answer. */
function numberIn({ apps, updates, save, kept, at }: Look, linux: boolean, changedAt: string | null): LastUpdateCheck | null {
  if (apps.phase !== 'answered' || updates.phase !== 'answered') return null;
  const { counts, checkedAt } = whatIsKnown({ scan: apps.answer, updates, save, kept, saveError: apps.saveError, at, linux, changedAt });
  const failed = updates.answer.sources.some((source) => source.status === 'failed');
  return checkedAt && (counts.updates > 0 || !failed) ? { checkedAt, count: counts.updates } : null;
}

async function keptSaves(settings: AppSettings): Promise<KeptSaves> {
  try {
    return { list: await listSaves(settings) };
  } catch (err) {
    return { problem: problemOf(err) };
  }
}

/** The automatic save when a person opens the screen. The engine does nothing when its switch is off. */
async function saveByItself(settings: AppSettings, kept: KeptSaves): Promise<KeptSaves> {
  try {
    const refresh = await refreshSave(settings, false);
    return { ...(refresh.status === 'saved' ? await keptSaves(settings) : kept), refresh };
  } catch (err) {
    return { ...kept, notSaved: problemOf(err) };
  }
}

async function scan(settings: AppSettings, save: string, onWait: OnWait): Promise<LookAtApps> {
  const run = (args: string[]) => ask(settings, 'scan', args, parseScan, onWait);
  const answered = (answer: ScanAnswer, saveError?: string): LookAtApps =>
    ({ phase: 'answered', answer, ...(saveError === undefined ? {} : { saveError }) });
  try {
    if (!save) return answered(await run([]));
    try {
      return answered(await run(['--manifest', save]));
    } catch (err) {
      // The save is damaged or gone. The apps on this computer are still worth showing.
      if (err instanceof EngineSaidNo && err.code.startsWith('MANIFEST_')) return answered(await run([]), oneLine(err.message));
      throw err;
    }
  } catch (err) {
    return { phase: 'failed', ...problemOf(err) };
  }
}

async function lookForUpdates(settings: AppSettings, onWait: OnWait): Promise<LookForUpdates> {
  try {
    return { phase: 'answered', answer: await ask(settings, 'updates', [], parseUpdates, onWait) };
  } catch (err) {
    return { phase: 'failed', ...problemOf(err) };
  }
}
