import { EngineEnvelopeError } from './engine-envelope-error';
import { backendErrorMessage } from './import-errors';
import { oneLine } from './setup-text';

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

/** The refusal of `refuse_own_cache` in cmd.rs: a copy in that folder is gone after the next start. */
const EMPTIED = /^Endstate empties this folder when it starts/;

const NOT_SAVED: SaveFailure = { title: NOT_WRITTEN, message: 'The file could not be saved. Nothing on this computer changed', elsewhere: false };

export function saveFailure(error: unknown): SaveFailure {
  // The engine writes its messages for a person.
  if (error instanceof EngineEnvelopeError) return { ...NOT_SAVED, message: oneLine(error.message) || NOT_SAVED.message };
  const said = backendErrorMessage(error);
  if (/^Source file does not exist/i.test(said)) return { ...NOT_SAVED, message: 'What Endstate had ready for the file is gone. Look again, then save', changed: true };
  if (said === NAME_IN_USE) return { ...NOT_SAVED, message: said, renames: true };
  if (EMPTIED.test(said)) return { ...NOT_SAVED, message: said, elsewhere: true };
  const number = Number(/\(os error (\d+)\)/.exec(said)?.[1]);
  const known = CAUSES.find(([numbers]) => numbers.includes(number))?.[1];
  if (known) return known;
  // An error of the system without a number that is known here says nothing to a person, and its words can name a path.
  if (!said || Number.isFinite(number) || (error instanceof Error && said !== error.message)) return NOT_SAVED;
  return { ...NOT_SAVED, message: oneLine(said) || NOT_SAVED.message };
}
