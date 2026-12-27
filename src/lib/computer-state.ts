/**
 * Whether the app did something to this computer or to its save since a moment.
 *
 * A look at the apps belongs to one state of the computer. A save, a set up, an undo or an update makes it
 * old when it begins, because nobody knows how far it came. When it ends, the look is old again.
 */

import { useSyncExternalStore } from 'react';

export interface ComputerState {
  /** Goes up when a change begins and when it ends. */
  changes: number;
  /** How many of these commands run now, with the work around them. */
  underWay: number;
  /** How many of them change apps or settings of this computer, and not only its save. */
  changing: number;
  /** When a change last began or ended, or null since the app started. */
  at: string | null;
  /** How the last of them ended, for a page that has nothing else to say it. Null as soon as the app looks at what the next one would do. */
  ended: EndedCommand | null;
  /** Where the last save wrote its file. Null as soon as something else begins than the note about that file. */
  saved: string | null;
}

export interface EndedCommand {
  command: string;
  /** `unsaid`: the engine gave no answer, or one that does not say how it went. */
  how: 'done' | 'part' | 'failed' | 'unsaid';
}

// nosemgrep: ep-word-set-hint-js -- commands of the engine, not free text
const CHANGING_APPS = new Set(['apply', 'restore', 'revert', 'rollback', 'bootstrap', 'install-updates']);
const CHANGING = new Set(['capture', ...CHANGING_APPS]);

/** `saves refresh` of a look adds to the newest save, and the look compares with the last one that the person answered. */
function changes(command: string, args: string[]): boolean {
  if (args.includes('--dry-run')) return false;
  if (command === 'saves') return args[0] === 'undo' || args[0] === 'keep' || args.includes('--by-hand');
  return CHANGING.has(command);
}

let state: ComputerState = { changes: 0, underWay: 0, changing: 0, at: null, ended: null, saved: null };
const listeners = new Set<() => void>();

function become(next: Partial<ComputerState>) {
  state = { ...state, ...next };
  for (const listener of [...listeners]) listener();
}

const step = (command: string, by: 1 | -1) => ({ underWay: state.underWay + by, changing: state.changing + (CHANGING_APPS.has(command) ? by : 0) });
const begins = (command: string, isAboutFile = false): Partial<ComputerState> => ({ ...step(command, 1), ended: null, ...(isAboutFile ? {} : { saved: null }) });
const ends = (command: string, ended: EndedCommand): Partial<ComputerState> => ({ ...step(command, -1), ended });
const isOther = (): Partial<ComputerState> => ({ changes: state.changes + 1, at: new Date().toISOString() });

interface AnyAnswer {
  envelope?: { success?: boolean; data?: { outcome?: string; partial?: boolean; failCount?: number; summary?: { failed?: number; notStarted?: number } } | null } | null;
}

/** Reads from the answer of a command how it ended. */
function endOf(command: string, result: unknown): EndedCommand {
  const { envelope } = (result ?? {}) as AnyAnswer;
  if (!envelope) return { command, how: 'unsaid' };
  if (envelope.success === false) return { command, how: 'failed' };
  const { outcome, partial, failCount, summary } = envelope.data ?? {};
  if (outcome === 'partial' || partial || failCount || summary?.failed || summary?.notStarted) return { command, how: 'part' };
  return { command, how: outcome === undefined || outcome === 'complete' ? 'done' : 'unsaid' };
}

/**
 * Work around such a command. The app writes a list or makes a folder before it starts the engine, and a file after
 * it. A page must not say in that time that nothing changes.
 */
export async function whileWorkChanges<T>(command: string, work: () => Promise<T>): Promise<T> {
  become(begins(command));
  let how: EndedCommand['how'] = 'failed';
  try {
    const result = await work();
    how = 'done';
    return result;
  } finally {
    become(ends(command, state.ended ?? { command, how }));
  }
}

/** Runs an engine command, and marks the state of the computer when the command can change it. */
export async function whileComputerChanges<T>(command: string, args: string[], run: () => Promise<T>): Promise<T> {
  if (!changes(command, args)) {
    if ((state.ended || state.saved) && args.includes('--dry-run')) become({ ended: null, saved: null });
    return run();
  }
  // The engine takes note of a file that is written already, and the file is good whatever comes of that.
  become({ ...isOther(), ...begins(command, command === 'saves' && args[0] === 'keep') });
  let ended: EndedCommand = { command, how: 'unsaid' };
  try {
    const result = await run();
    ended = endOf(command, result);
    return result;
  } finally {
    become({ ...isOther(), ...ends(command, ended) });
  }
}

/** A save wrote its file. A page that breaks after this can still say so. */
export const fileIsSaved = (path: string): void => become({ saved: path });

export const computerState = (): ComputerState => state;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const useComputerState = (): ComputerState => useSyncExternalStore(subscribe, computerState);
