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
  /** How many commands write to the online backup or to its account now. A page of this computer does not wait for them. */
  online: number;
  /** How many of all these began since the app started. */
  begun: number;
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
const AT_WORK = new Set(['capture', 'lock', 'unlock', 'extract-settings', ...CHANGING_APPS]);

// nosemgrep: ep-word-set-hint-js -- commands of the engine, not free text
const ONLINE_LOOKS = new Set(['status', 'list', 'versions', 'estimate', 'subscribe', 'browser-session']);
const isOnlineWork = (command: string, [what]: string[]): boolean => command === 'account' || (command === 'backup' && !ONLINE_LOOKS.has(what));

/** `capture` and `unlock` write to a folder of the app. The save of the person changes when its file is there, also with `lock`. `extract-settings` makes a folder that nothing else reads. */
const isLookAlone = (command: string) => command === 'capture' || isBesideASave(command);
const isBesideASave = (command: string) => command === 'lock' || command === 'unlock' || command === 'extract-settings';

/** `saves refresh` of a look adds to the newest save, and the look compares with the last one that the person answered. */
function isWork(command: string, args: string[]): boolean {
  if (args.includes('--dry-run')) return false;
  if (command === 'saves') return args[0] === 'undo' || args[0] === 'keep' || args.includes('--by-hand');
  return AT_WORK.has(command);
}

let state: ComputerState = { changes: 0, underWay: 0, changing: 0, online: 0, begun: 0, at: null, ended: null, saved: null };
const listeners = new Set<() => void>();

function become(next: Partial<ComputerState>) {
  state = { ...state, ...next };
  for (const listener of [...listeners]) listener();
}

const step = (command: string, by: 1 | -1) => ({ underWay: state.underWay + by, changing: state.changing + (CHANGING_APPS.has(command) ? by : 0) });
const begins = (command: string, isAboutFile = false): Partial<ComputerState> => ({ ...step(command, 1), begun: state.begun + 1, ended: null, ...(isAboutFile ? {} : { saved: null }) });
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

/** Runs an engine command. It is under way when others have to wait for it, and it makes what is known old when it can change the computer. */
export async function whileComputerChanges<T>(command: string, args: string[], run: () => Promise<T>): Promise<T> {
  if (isOnlineWork(command, args)) {
    become({ online: state.online + 1, begun: state.begun + 1 });
    try { return await run(); } finally { become({ online: state.online - 1 }); }
  }
  if (!isWork(command, args)) {
    if ((state.ended || state.saved) && args.includes('--dry-run')) become({ ended: null, saved: null });
    return run();
  }
  // The engine takes note of a file that is written already, and the file is good whatever comes of that.
  const other = () => (isLookAlone(command) ? {} : isOther());
  become({ ...other(), ...begins(command, (command === 'saves' && args[0] === 'keep') || isBesideASave(command)) });
  let ended: EndedCommand = { command, how: 'unsaid' };
  try {
    const result = await run();
    ended = endOf(command, result);
    return result;
  } finally {
    become({ ...other(), ...ends(command, ended) });
  }
}

/** A save wrote its file. A page that breaks after this can still say so. */
export const fileIsSaved = (path: string): void => become({ ...isOther(), saved: path });

export const computerState = (): ComputerState => state;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Whether something is at work that an end of Endstate would cut off. */
export const isAtWork = ({ underWay, online }: ComputerState = state): boolean => underWay > 0 || online > 0;

export const useComputerState = (): ComputerState => useSyncExternalStore(subscribe, computerState);
