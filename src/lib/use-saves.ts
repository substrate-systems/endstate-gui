/** The commands of the engine for the saves that it keeps on this computer. */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../settings';
import { askEngine, EngineSaidNo, problemOf, type Problem } from './ask-engine';
import { readCapture } from './captures';
import { useComputerState } from './computer-state';
import { cannotUseLine, keptLines, notNotedLine } from './save-words';
import { parseKept, parseRefresh, parseSavesList, parseUndo, type RefreshAnswer, type SaveEntry, type SavesList, type UndoAnswer } from './saves-answer';

export const listSaves = (settings: AppSettings): Promise<SavesList> => askEngine(settings, 'saves', ['list'], parseSavesList);

/** Puts what changed into the save. `byHand` is the press on "Save them". Otherwise the switch decides. */
export const refreshSave = (settings: AppSettings, byHand: boolean): Promise<RefreshAnswer> =>
  askEngine(settings, 'saves', ['refresh', ...(byHand ? ['--by-hand'] : [])], parseRefresh);

/** Takes back the newest save, or goes back to an earlier one. A preview changes nothing. */
const undoSave = (settings: AppSettings, id: string, { to, preview }: { to?: string; preview: boolean }): Promise<UndoAnswer> =>
  askEngine(settings, 'saves', ['undo', '--id', id, ...(to ? ['--to', to] : []), ...(preview ? ['--dry-run'] : [])], (data) => parseUndo(data, preview));

/**
 * Tells the engine that this file is the save of this computer now, and gives the lines that the person has to know.
 * `cause`: what stopped it, in the words of the system. It is for the details.
 * It never throws, because the file is there whatever the engine says.
 * `readable` is the same save without its password. The engine keeps that one, and its list names `file`.
 */
export async function noteSave(settings: AppSettings, file: string, readable = file): Promise<{ lines: string[]; cause?: string }> {
  try {
    return { lines: keptLines(await readCapture(readable, () => askEngine(settings, 'saves', ['keep', '--from', readable, ...(readable === file ? [] : ['--locked', file])], parseKept))) };
  } catch (err) {
    const problem = problemOf(err);
    return { lines: [(err instanceof EngineSaidNo && err.code === 'MANIFEST_VALIDATION_ERROR' ? cannotUseLine : notNotedLine)(problem)], cause: problem.cause };
  }
}

/** What the engine said of the newest save. */
export interface SaveNote { path: string; lines: string[]; cause?: string }

/**
 * `begin` is for each file that a save wrote. What was said of an earlier save is not about this one, also at the same
 * place and also when it comes late. `tells` is false for a file that the engine does not take. `readable` as above.
 */
export function useSaveNote() {
  const [note, setNote] = useState<SaveNote | null>(null);
  const newest = useRef(0);
  const begin = useCallback((settings: AppSettings, path: string, tells: boolean, readable = path) => {
    const turn = ++newest.current;
    setNote(null);
    // The file is good whatever comes of this, so nobody waits for it.
    if (tells) void noteSave(settings, path, readable).then((said) => { if (turn === newest.current) setNote({ path, ...said }); });
  }, []);
  return { note, begin };
}

/** What to do about a list of saves that is too old. The app reads it again by itself after a step that failed. */
const OWN_REMEDY: ReadonlyMap<string, string | undefined> = new Map([
  ['SAVE_NOT_NEWEST', undefined],
  ['SAVE_NOT_KEPT', 'Choose another save in the list.'],
]);

/** What a person did with the saves, and how it went. */
export type SaveStep =
  | { phase: 'working'; what: 'save' | 'undo' | 'look' }
  | { phase: 'saved'; answer: RefreshAnswer }
  | { phase: 'undone'; entry: Pick<SaveEntry, 'id' | 'kind' | 'madeAt'>; changes: number; to?: SaveEntry }
  /** What going back to a save would change. The person has not decided yet. */
  | { phase: 'asks'; newest: string; to: SaveEntry; answer: UndoAnswer }
  | { phase: 'failed'; what: 'save' | 'undo' | 'look'; problem: Problem };

export function useSaveSteps(settings: AppSettings) {
  const [step, setStep] = useState<SaveStep | null>(null);
  const given = useRef(settings);
  given.current = settings;
  const busy = useRef(false);

  const work = useCallback(async (what: 'save' | 'undo' | 'look', run: () => Promise<SaveStep>) => {
    if (busy.current) return;
    busy.current = true;
    setStep({ phase: 'working', what });
    try {
      setStep(await run());
    } catch (err) {
      const problem = problemOf(err);
      if (err instanceof EngineSaidNo && OWN_REMEDY.has(err.code)) problem.remedy = OWN_REMEDY.get(err.code);
      setStep({ phase: 'failed', what, problem });
    } finally {
      busy.current = false;
    }
  }, []);

  const save = useCallback(() => work('save', async () => ({ phase: 'saved', answer: await refreshSave(given.current, true) })), [work]);
  const undo = useCallback((entry: Pick<SaveEntry, 'id' | 'kind' | 'madeAt'>, to?: SaveEntry) => work('undo', async () => {
    const { changes } = await undoSave(given.current, entry.id, { to: to?.id, preview: false });
    return { phase: 'undone', entry, to, changes: changes.length };
  }), [work]);
  const askToGoBack = useCallback((newest: string, to: SaveEntry) => work('look', async () => (
    { phase: 'asks', newest, to, answer: await undoSave(given.current, newest, { to: to.id, preview: true }) }
  )), [work]);
  /** Takes the answer or the question off the screen. A command goes on. */
  const clear = useCallback(() => { if (!busy.current) setStep(null); }, []);
  return { step, save, undo, askToGoBack, clear };
}

export type SavesShown = { phase: 'reading' } | { phase: 'read'; list: SavesList } | { phase: 'failed'; problem: Problem };

/**
 * The list of saves while its screen is open. It is read again when a command that can change the saves begins or ends,
 * and when a `step` failed, because the list on screen can be older than the saves.
 */
export function useSavesList(settings: AppSettings, open: boolean, step?: SaveStep | null, /** A new number reads the list again. */ times = 0): SavesShown {
  const [shown, setShown] = useState<SavesShown>({ phase: 'reading' });
  const { changes } = useComputerState();
  const failed = step?.phase === 'failed' ? step : null;
  const given = useRef(settings);
  given.current = settings;
  useEffect(() => {
    if (!open) return;
    let wanted = true;
    listSaves(given.current).then(
      (list) => { if (wanted) setShown({ phase: 'read', list }); },
      (err) => { if (wanted) setShown({ phase: 'failed', problem: problemOf(err) }); },
    );
    return () => { wanted = false; };
  }, [open, changes, failed, times]);
  return shown;
}
