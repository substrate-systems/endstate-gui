/**
 * The look at this computer: `scan`, and then `updates`. An engine that keeps saves first says which save to
 * compare with, and at the end puts what changed into the save.
 *
 * It starts when a person opens the screen or asks again, and when the computer or its save changed while
 * the screen is open. Each step asks the package managers, and every other command waits for that. So when the
 * person leaves, the look ends behind the step that runs, and goes on from there when they come back soon.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { AppSettings } from '../settings';
import { askEngine, EngineSaidNo, problemOf, waitOf, type LongInstaller, type Wait } from './ask-engine';
import { computerState, useComputerState } from './computer-state';
import type { LastUpdateCheck } from './last-update-check';
import { forgetPrograms, iconOf, noteProgram, programsSeen, rememberApps } from './known-apps';
import { joinUpdates, parseScan, parseUpdates, type ScanAnswer, type UpdatesSoFar } from './manage-answer';
import { whatIsKnown, type KeptSaves, type LookForUpdates } from './manage-known';
import { withPrograms } from './seen-programs';
import { oneLine } from './setup-text';
import { isInstalledAppEvent, isUpdatesEvent, type StreamingEvent } from './streaming-events';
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

/** How often a step of the look starts again after another command stopped it. */
const STARTS_AGAIN = 3;

/** The apps of a scan that is not older than this are the apps of now. The screen has the time, and a button for a new look. */
const HOLDS_FOR = 120_000;

/** Another command needed the package managers, so the answer lacks what they know. */
const gaveWay = (sources: ReadonlyArray<{ status: string; reason?: string }>) => sources.some(({ status, reason }) => status === 'failed' && reason === 'stopped');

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
  /** The person does nothing that waits for the engine: they look at the apps, or at the start screen. */
  idle: boolean;
  /** `null` when the number that this look gave no longer holds. */
  onChecked: (check: LastUpdateCheck | null) => void;
}

type OnWait = (wait: Wait) => void;

/** `onWait` is called while another run of Endstate uses the package managers. */
const ask = <T,>(settings: AppSettings, command: 'scan' | 'updates', args: string[], parse: (data: unknown) => T, onWait: OnWait, onEvent?: (event: StreamingEvent) => void) =>
  askEngine(settings, command, args, parse, (event) => (event.event === 'waiting' ? onWait(waitOf(event)) : onEvent?.(event)));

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
  /** The look as it stands, because a step can end between two renders. */
  const newestLook = useRef<Look | null>(null);
  const scannedAt = useRef(0);

  /** `new`: also when the last look still holds. `rest`: only the steps that the last look did not come to. */
  const go = useCallback(async (what: 'new' | 'open' | 'rest') => {
    // A command that changes the computer has the package managers now. The look comes after it.
    if (running.current || computerState().underWay > 0) return;
    const of = subjectNow();
    const before = newestLook.current?.of === of && newestLook.current.apps.phase === 'answered' ? newestLook.current : null;
    const isOld = what === 'new' || !before || (what === 'open' && Date.now() - scannedAt.current > HOLDS_FOR);
    if (isOld && what === 'rest') return;
    running.current = true;
    const holds = () => subjectNow() === of;
    /** The person still waits for the next step, and nothing else does. */
    const goesOn = () => now.current.open && holds() && computerState().underWay === 0;
    const { settings, canLookForUpdates, keepsSaves } = now.current;
    const set = (more: Partial<Look>) => {
      newestLook.current = { ...newestLook.current!, ...more };
      setLooks((looks) => ({ ...looks, look: newestLook.current }));
    };

    try {
      if (isOld) {
        let { save } = now.current;
        newestLook.current = { save, of, at: new Date().toISOString(), apps: { phase: 'scanning' }, updates: LOOKING };
        // The apps of the last look stay on the screen, unless they belong to another save or an older state.
        setLooks({ last: before, look: newestLook.current });
        forgetPrograms();
        const kept = keepsSaves ? await keptSaves(settings) : undefined;
        if (kept?.problem) save = '';
        else if (kept?.list?.compareWith) save = kept.list.compareWith.file;
        set({ kept, save });
        const scanNow = () => scan(settings, save, (waiting) => set({ apps: { phase: 'scanning', waiting } }));
        const isStopped = (apps: LookAtApps) => apps.phase === 'answered' && gaveWay(apps.answer.sources);
        let scanned = await scanNow();
        for (let starts = 0; isStopped(scanned) && goesOn() && starts < STARTS_AGAIN; starts++) scanned = await scanNow();
        // Without the list nobody knows the save to compare with.
        // Shown before `rememberApps`, or the screen would go back to the apps of the last look for one frame.
        flushSync(() => set({ apps: scanned.phase === 'answered' && kept?.problem ? { ...scanned, saveError: kept.problem.message } : scanned }));
        if (scanned.phase !== 'answered') return;
        // What gave way holds for nobody who comes back.
        scannedAt.current = isStopped(scanned) ? 0 : Date.now();
        const { apps, sources } = scanned.answer;
        if (!sources.some(({ status }) => status === 'failed')) rememberApps(apps.filter(({ change }) => change !== 'gone'));
      }

      for (let starts = 0; goesOn() && newestLook.current!.updates.phase === 'looking'; starts++) {
        if (!canLookForUpdates) {
          set({ updates: { phase: 'unsupported' } });
          break;
        }
        const updates = await lookForUpdates(settings, (waiting) => set({ updates: { phase: 'looking', waiting } }), (soFar) => set({ updates: { phase: 'looking', soFar } }));
        const isStopped = updates.phase === 'answered' && gaveWay(updates.answer.sources);
        // Another command needed the package managers. A new look for updates comes after it.
        if (!isStopped || starts === STARTS_AGAIN) set({ updates });
      }

      // It looks at every app once more, so it is the last step and stands in nobody's way.
      const { kept, updates } = newestLook.current!;
      if (updates.phase !== 'looking' && kept?.list?.newest && !kept.refresh && !kept.notSaved && holds() && now.current.idle && computerState().underWay === 0) {
        set({ kept: await saveByItself(settings, kept) });
      }
    } finally {
      running.current = false;
      if (now.current.open && !holds()) void go('open');
    }
  }, [subjectNow]);
  const lookAgain = useCallback(() => go('new'), [go]);

  const held = state.underWay > 0;
  useEffect(() => {
    if (input.open && !held) void go('open');
  }, [input.open, held, subject, go]);
  useEffect(() => {
    if (input.idle && !held) void go('rest');
  }, [input.idle, held, go]);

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

  return { look: newest, last: current(last), lookAgain, changedAt: state.at, held };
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
  const run = (args: string[]) => ask(settings, 'scan', args, parseScan, onWait, (event) => { if (isInstalledAppEvent(event)) noteProgram(event); });
  const answered = (answer: ScanAnswer, saveError?: string): LookAtApps =>
    ({ phase: 'answered', answer: withPrograms(answer, programsSeen(), ({ ref, name }) => iconOf({ refs: [ref], name })), ...(saveError === undefined ? {} : { saveError }) });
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

/** `onMore`: a package manager has answered, and others still look. */
async function lookForUpdates(settings: AppSettings, onWait: OnWait, onMore: (soFar: UpdatesSoFar) => void): Promise<LookForUpdates> {
  let soFar: UpdatesSoFar | undefined;
  try {
    return { phase: 'answered', answer: await ask(settings, 'updates', [], parseUpdates, onWait, (event) => {
      if (!isUpdatesEvent(event)) return;
      soFar = joinUpdates(soFar, event);
      if (soFar) onMore(soFar);
    }) };
  } catch (err) {
    return { phase: 'failed', ...problemOf(err) };
  }
}
