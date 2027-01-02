/** The steps of a save with a password, for its screens. No step holds the password. */

import { useCallback, useRef, useState } from 'react';
import type { DiscoveredProfile } from '../file-discovery';
import type { AppSettings } from '../settings';
import { failureOf, LockedSaveFailed, type LockFailure } from './locked-save';
import { leaveOpenedSave, openLockedSave } from './opened-saves';

export type LockedWork<T> =
  | { phase: 'asks' }
  | { phase: 'working' }
  | { phase: 'done'; result: T }
  /** The person can try again from here. */
  | { phase: 'failed'; failure: LockFailure };

function failureFrom(err: unknown): LockFailure {
  if (err instanceof LockedSaveFailed) return err.failure;
  console.error('[locked-save]', err);
  return failureOf('other', 'Endstate could not do this.');
}

/** One opening. A second one does not begin while it works, unless the person went back to the question before. It gives the result, or null when there is none. */
export function useLockedWork<T>() {
  const [work, setWork] = useState<LockedWork<T>>({ phase: 'asks' });
  const turn = useRef(0);
  const busy = useRef(false);
  const run = useCallback(async (step: () => Promise<T>): Promise<T | null> => {
    if (busy.current) return null;
    busy.current = true;
    const mine = ++turn.current;
    const show = (next: LockedWork<T>) => { if (mine === turn.current) setWork(next); };
    show({ phase: 'working' });
    try {
      const result = await step();
      show({ phase: 'done', result });
      return result;
    } catch (err) {
      show({ phase: 'failed', failure: failureFrom(err) });
      return null;
    } finally {
      if (mine === turn.current) busy.current = false;
    }
  }, []);
  /** Goes back to the question. What works now goes on, and nobody sees how it ends. */
  const reset = useCallback(() => { turn.current += 1; busy.current = false; setWork({ phase: 'asks' }); }, []);
  return { work, run, reset };
}

/** A file with a password that the person wants to open. */
export interface LockedFile { path: string; name: string }

/** Asks for the password of one file and opens it. `onOpened` gets the readable save. */
export function useLockedOpening(settings: AppSettings, onOpened: (save: DiscoveredProfile) => void) {
  const [file, setFile] = useState<LockedFile | null>(null);
  const { work, run, reset } = useLockedWork<DiscoveredProfile>();
  const wanted = useRef<LockedFile | null>(null);
  const given = useRef({ settings, onOpened });
  given.current = { settings, onOpened };

  /** Takes a new file, or none when the person leaves. */
  const ask = useCallback((path: string | null) => {
    wanted.current = path === null ? null : { path, name: path.split(/[\\/]/).pop() || path };
    setFile(wanted.current);
    reset();
  }, [reset]);
  const open = useCallback(async (password: string) => {
    const mine = wanted.current;
    if (!mine) return;
    const save = await run(() => openLockedSave(given.current.settings, mine.path, password));
    if (!save) return;
    // The person left, or took another file, while the engine worked. Nobody sees this save.
    if (wanted.current !== mine) return leaveOpenedSave(save.path);
    ask(null);
    given.current.onOpened(save);
  }, [run, ask]);
  return { file, work, ask, open };
}
