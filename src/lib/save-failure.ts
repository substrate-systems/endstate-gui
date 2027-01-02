import { EngineEnvelopeError } from './engine-envelope-error';
import { backendErrorMessage } from './import-errors';
import { LockedSaveFailed, type LockFailure } from './locked-save';
import { oneLine, withoutStop } from './setup-text';

/** Why a save was not written, in words for a person, and what helps. */
export interface SaveFailure {
  title: string;
  message: string;
  /** Another place helps more than the same one again. */
  elsewhere: boolean;
  /** What the save was made from is not here any more, so it starts with a new look. */
  changed?: boolean;
  /** The same name is refused again, so the person takes another one first. */
  renames?: boolean;
  /** Only the lock failed for want of memory. The same save goes without a password. */
  locks?: boolean;
}

export const NOT_WRITTEN = 'Your file was not saved';

/**
 * What the system answers when it cannot write, by its own number. Windows, macOS and Linux number their errors in
 * their own way, and no number here means two different things that a copy of a file can end with. Its words are in
 * the language of the system, so they do not count.
 */
const CAUSES: ReadonlyArray<readonly [numbers: readonly number[], failure: SaveFailure]> = [
  [[28, 39, 112, 122], { title: NOT_WRITTEN, message: 'The disk is full. Make room on it, or choose another place. Nothing is lost', elsewhere: true }],
  [[1, 5, 13, 19, 30], { title: NOT_WRITTEN, message: 'Endstate can’t write to this folder. Nothing on this computer changed', elsewhere: true }],
  [[2, 3, 21, 53, 55, 64, 67, 1167, 1231], { title: NOT_WRITTEN, message: 'The folder is not there any more. If it is on a drive, plug it in, then try again. Nothing is lost', elsewhere: false }],
  [[26, 32, 33], { title: NOT_WRITTEN, message: 'Another program has this file open. Close it there, then try again. Nothing is lost', elsewhere: false }],
];

/** The save that the scheduled checks use holds the whole computer. One with less in it never takes its place. */
export const NAME_IN_USE = 'Scheduled checks use this file. Choose another name for this save.';

const SOURCE_GONE: SaveFailure = { title: NOT_WRITTEN, message: 'What Endstate had ready for the file is gone. Look again, then save', elsewhere: false, changed: true };
/** The refusal of `refuse_own_cache` in cmd.rs: a copy in that folder is gone after the next start. */
const EMPTIED = /^Endstate empties this folder when it starts/;

const NOT_SAVED: SaveFailure = { title: NOT_WRITTEN, message: 'The file could not be saved. Nothing on this computer changed', elsewhere: false };

/** The chosen place has nothing of the save after any of these. */
function lockFailure({ kind, text }: LockFailure): SaveFailure {
  switch (kind) {
    case 'no-answer': return { title: NOT_WRITTEN, message: 'It stopped before the file was locked. Often there was too little free memory. Close other programs and try again', elsewhere: false, locks: true };
    case 'no-space': return CAUSES[0][1];
    case 'no-permission': return CAUSES[1][1];
    case 'not-found': return SOURCE_GONE;
    default: return { ...NOT_SAVED, message: withoutStop(text) || NOT_SAVED.message };
  }
}

export function saveFailure(error: unknown): SaveFailure {
  if (error instanceof LockedSaveFailed) return lockFailure(error.failure);
  // The engine writes its messages for a person.
  if (error instanceof EngineEnvelopeError) return { ...NOT_SAVED, message: oneLine(error.message) || NOT_SAVED.message };
  const said = backendErrorMessage(error);
  if (/^Source file does not exist/i.test(said)) return SOURCE_GONE;
  if (said === NAME_IN_USE) return { ...NOT_SAVED, message: said, renames: true };
  if (EMPTIED.test(said)) return { ...NOT_SAVED, message: said, elsewhere: true };
  const number = Number(/\(os error (\d+)\)/.exec(said)?.[1]);
  const known = CAUSES.find(([numbers]) => numbers.includes(number))?.[1];
  if (known) return known;
  // An error of the system without a number that is known here says nothing to a person, and its words can name a path.
  if (!said || Number.isFinite(number) || (error instanceof Error && said !== error.message)) return NOT_SAVED;
  return { ...NOT_SAVED, message: oneLine(said) || NOT_SAVED.message };
}
