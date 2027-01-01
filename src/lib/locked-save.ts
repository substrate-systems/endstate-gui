/**
 * A save with a password: whether this engine can make and open one, what a password needs, and what went wrong.
 *
 * The password goes to the engine on its standard input, and nowhere else. No answer, error or state here holds it.
 */

import type { AppSettings } from '../settings';
import type { EndstateCapabilitiesData, EndstateEnvelope } from '../types';
import { isFields, rowsIfAny, shown, word } from './answer-shape';
import { runEndstateOnce } from './engine-exec';
import { joinLocalPath } from './local-path';
import { engineHasCommand } from './manage-capabilities';
import { DEFAULT_BUNDLE_EXTENSION } from './profile-extensions';
import { cleanName, nameProblem } from './save-name';
import { oneLine, plainSentences } from './setup-text';
import { invoke } from './tauri-bridge';

/** Whether this engine makes and opens a save with a password. Without that, no screen offers one. */
export const canLock = (caps: EndstateCapabilitiesData | null | undefined): boolean => engineHasCommand(caps, 'lock') && engineHasCommand(caps, 'unlock');

/** Why this engine cannot open a save with a password, or null when it can. `isOwn`: the person chose an engine of their own. */
export function lockBlock(caps: EndstateCapabilitiesData | null | undefined, isOwn: boolean): string | null {
  if (!caps) return 'Endstate could not read what its engine can do. Restart Endstate and try again.';
  if (canLock(caps)) return null;
  return isOwn
    ? 'This save is locked, and the engine that you chose in Settings is too old to open it'
    : 'This save is locked, and this Endstate is too old to open it';
}

const LOCKED_LINE = 'age-encryption.org/v1\n';

/** Those of the files that have a password, by their first line. The name does not count. */
export async function lockedAmong(paths: readonly string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  const locked = await invoke<unknown>('locked_saves', { paths }).catch(() => []);
  return Array.isArray(locked) ? locked.filter((path) => paths.includes(path)) : [];
}

/** The same for a file without a path, as a browser gives it. */
export async function isLockedFile(file: File): Promise<boolean> {
  try {
    return (await file.slice(0, LOCKED_LINE.length).text()) === LOCKED_LINE;
  } catch {
    // The import reads the file next, and says why it cannot.
    return false;
  }
}

const LOCKED_NAME = / \(locked\)$/i;

/** The suggested name of the file with a password. */
export const lockedName = (name: string): string => `${cleanName(name).replace(LOCKED_NAME, '')} (locked)${DEFAULT_BUNDLE_EXTENSION}`;

/** The name of the opened save. The file can have any name, so one that no system takes gives `save`. */
function openedName(path: string): string {
  const name = cleanName(path.split(/[\\/]/).pop() ?? '').replace(LOCKED_NAME, '').trim();
  return `${nameProblem(name) ? 'save' : name}${DEFAULT_BUNDLE_EXTENSION}`;
}

/** What the design of this feature says to a person. */
export const LOCK_WORDS = {
  before: 'Nobody can open this file without the password. Endstate cannot reset it or look it up. Write it down.',
  hint: 'Take four words that have nothing to do with each other.',
  goOnWithout: 'Go on without one',
  after: (version?: string) => `The other computer needs Endstate${version ? ` ${version} or newer` : ' in a newer version'}. Update it first. An older one cannot read the file.`,
  scheduledChecks: 'The scheduled checks do not use this file.',
  documents: 'The password does not protect the documents on this disk. Anybody who has the disk can open them. Keep it with you, and delete the copy after the move.',
} as const;

export interface PasswordSuggestion {
  /** `login_found`: a login is in the saved settings. `can_hold_login`: they are of a kind in which people keep one. */
  why: 'login_found' | 'can_hold_login';
  /** The apps with a login that was found. */
  found: string[];
  /** The other apps whose settings can hold one. */
  possible: string[];
  text: string;
}

/**
 * Whether to suggest a password, from `privateContent` of a capture. No suggestion never means that the save holds
 * nothing private. `turnedDown`: the person went on without one before. A login that was found is suggested all the same.
 */
export function passwordSuggestion(privateContent: unknown, turnedDown = false): PasswordSuggestion | null {
  const rows = rowsIfAny(privateContent);
  const names = (reason: PasswordSuggestion['why']) => rows.filter((row) => word(row, 'reason') === reason).map((row) => shown(row, 'displayName') ?? shown(row, 'moduleId') ?? 'App without a name');
  const [found, possible] = [names('login_found'), names('can_hold_login')];
  const count = found.length + possible.length;
  if (count === 0 || (turnedDown && found.length === 0)) return null;
  return {
    why: found.length > 0 ? 'login_found' : 'can_hold_login',
    found,
    possible,
    text: `Settings of ${count} ${count === 1 ? 'program' : 'programs'} can hold private text. We suggest a password.`,
  };
}

export const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_BYTES = 4095;
const NOT_TYPED = /[\p{Cc}\uFEFF]/u;

/** What a new password needs, for each line of the screen while the person types. */
export interface PasswordChecks {
  longEnough: boolean;
  /** False for a line ending, a tab or another mark that came along with a copied text. */
  isText: boolean;
  /** False for a password that is longer than the engine takes. */
  fits: boolean;
  /** The two entries are equal, and not empty. Spaces count, also at the ends. */
  same: boolean;
  /** The save can begin. */
  ready: boolean;
}

export function passwordChecks(first: string, second: string): PasswordChecks {
  // The engine counts in this form, and one letter can be typed in two ways.
  const [password, again] = [first.normalize('NFC'), second.normalize('NFC')];
  const checks = {
    longEnough: [...password].length >= MIN_PASSWORD_LENGTH,
    isText: !NOT_TYPED.test(password),
    fits: new TextEncoder().encode(first).length <= MAX_PASSWORD_BYTES,
    same: password !== '' && password === again,
  };
  return { ...checks, ready: Object.values(checks).every(Boolean) };
}

export type LockFailureKind =
  | 'wrong-password' | 'no-password' | 'password-too-short' | 'password-not-text'
  | 'no-memory' | 'no-space' | 'not-written' | 'no-permission' | 'name-taken' | 'damaged' | 'locked-with-key' | 'not-a-save' | 'not-found'
  | 'needs-update' | 'readable-copy-left' | 'already-locked' | 'not-locked' | 'too-costly' | 'stopped'
  | 'no-engine' | 'other';

export interface LockFailure {
  kind: LockFailureKind;
  text: string;
  /** The text is not from the design, so it can still change. */
  isDraft: boolean;
  /** Where a readable copy of the save can still be. The person has to delete these files. */
  places?: string[];
  /** What ended the work, when a readable copy stayed. */
  because?: LockFailure;
  /** What the engine said without its advice, which can be about a command. */
  said?: string;
  /** The technical reason, for the details. */
  cause?: string;
}

/** A lock or an opening that did not work. Its message never holds the password. */
export class LockedSaveFailed extends Error {
  constructor(readonly failure: LockFailure) {
    super(failure.text);
    this.name = 'LockedSaveFailed';
  }
}

const DESIGNED: Partial<Record<LockFailureKind, string>> = {
  'wrong-password': 'This password does not open the save. Check capital letters and the keyboard language. If you are sure, copy the file again: it may be damaged.',
  'no-password': 'No password came in.',
  'no-memory': 'There is not enough free memory. Close other programs and try again.',
  damaged: 'This file is damaged or incomplete. Copy it again from where it came.',
  'readable-copy-left': 'Connect the disk again and delete this file.',
};

const KINDS: ReadonlyMap<string, LockFailureKind> = new Map([
  ['SAVE_PASSWORD_WRONG', 'wrong-password'],
  ['SAVE_PASSWORD_MISSING', 'no-password'],
  ['SAVE_PASSWORD_TOO_SHORT', 'password-too-short'],
  ['SAVE_PASSWORD_NOT_TEXT', 'password-not-text'],
  ['SAVE_OUTPUT_EXISTS', 'name-taken'],
  ['SAVE_LOCKED', 'already-locked'],
  ['SAVE_NOT_LOCKED', 'not-locked'],
  ['SAVE_COST_TOO_HIGH', 'too-costly'],
  ['SAVE_STOPPED', 'stopped'],
  ['SAVE_READABLE_COPY_LEFT', 'readable-copy-left'],
  ['MANIFEST_NOT_FOUND', 'not-found'],
  ['MANIFEST_WRITE_FAILED', 'not-written'],
  ['PERMISSION_DENIED', 'no-permission'],
]);

/** The engine has one code for a file that it cannot use, and a reason beside it. Without a reason nobody says that the file is damaged. */
const FILE_REASONS: ReadonlyMap<string, LockFailureKind> = new Map([
  ['damaged', 'damaged'],
  ['locked_with_key', 'locked-with-key'],
  ['not_a_save', 'not-a-save'],
]);

/** The engine has one code for each file that it cannot write. Only its reason says that the disk is full. */
const DISK_FULL = /no space left|not enough space|disk is full|quota exceeded/i;

export function failureOf(kind: LockFailureKind, said: string, more: Partial<LockFailure> = {}): LockFailure {
  const designed = DESIGNED[kind];
  return { kind, text: designed ?? said, isDraft: designed === undefined, ...more };
}

/** A failure from the error of an answer. */
function failureIn(error: unknown): LockFailure {
  const from = isFields(error) ? error : {};
  const detail = isFields(from.detail) ? from.detail : {};
  const cause = word(detail, 'error');
  const name = word(from, 'code') ?? '';
  const code = (name === 'MANIFEST_PARSE_ERROR' ? FILE_REASONS.get(word(detail, 'reason') ?? '') : KINDS.get(name)) ?? 'other';
  const kind = code === 'not-written' && DISK_FULL.test(cause ?? '') ? 'no-space' : code;
  const message = plainSentences(word(from, 'message'));
  const said = [word(from, 'message'), word(from, 'remediation')].map(plainSentences).filter(Boolean).join(' ') || 'The engine gave no reason.';
  return failureOf(kind, said, {
    ...(message && { said: message }),
    ...(cause && { cause: oneLine(cause) }),
    ...(kind === 'readable-copy-left' && {
      places: Array.isArray(detail.paths) ? detail.paths.filter((path): path is string => typeof path === 'string' && path !== '') : [],
      ...(isFields(detail.reason) && { because: failureIn(detail.reason) }),
    }),
  });
}

/** On some disks the engine says this before it writes, for a run that is cut off. */
const CAN_STAY = /a readable copy of the save can stay at (.+)\. Delete it then\.\s*$/m;

async function run(settings: AppSettings, command: 'lock' | 'unlock', from: string, out: string, password: string): Promise<void> {
  const result = await runEndstateOnce<EndstateEnvelope<unknown>>(settings, command, ['--from', from, '--out', out], `${password}\n`);
  if (result.envelope?.success === true) return;
  if (result.envelope) throw new LockedSaveFailed(failureIn(result.envelope.error));
  const { exitCode, stderr } = result.success ? result : result.error;
  if (!exitCode) throw new LockedSaveFailed(failureOf('no-engine', 'The engine gave no answer.'));
  // The engine ends like this when the system gives it no memory. Nothing else of the two commands ends without an answer.
  const noMemory = failureOf('no-memory', '');
  const place = CAN_STAY.exec(stderr ?? '')?.[1];
  throw new LockedSaveFailed(place ? failureOf('readable-copy-left', '', { places: [place], because: noMemory }) : noMemory);
}

/**
 * Writes the file with the password straight to its place. `from` is the ordinary save in the folder of the app. The
 * engine makes the new file in one step, so nothing readable is ever at the chosen place, and it replaces no file.
 */
export const lockSave = (settings: AppSettings, from: string, out: string, password: string): Promise<void> => run(settings, 'lock', from, out, password);

/** Writes the readable save into `folder`, and gives its path. Only `openLockedSave` calls this: it looks after the folder. */
export async function unlockInto(settings: AppSettings, from: string, folder: string, password: string): Promise<string> {
  const out = joinLocalPath(folder, openedName(from));
  await run(settings, 'unlock', from, out, password);
  return out;
}
