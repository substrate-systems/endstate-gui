/**
 * What happened to the plain files of a setup, one by one. The engine writes them one after the other, goes on after a
 * file that failed, and has one word for all of them: `rollback_failed` when some came and one failed, although it put
 * nothing back. Only the events of the files say which came, and the line, the card and the list all read them here.
 */
import type { ConfigResolution } from '@/types';
import type { AppEvent } from './apply-utils';
import { appModuleKey } from './settings-kind';
import { quotedName } from './setup-text';

/** The one set that the engine makes of the plain files of an app. */
const PLAIN = 'legacy';
/** The save does not have the file. */
export const SOURCE_MISSING = 'source_missing';

export type FileEvent = Pick<AppEvent, 'kind' | 'restoreStatus' | 'module' | 'configSet' | 'file' | 'cause' | 'said'>;

export const isPlainSet = (row: object): boolean => 'configSetId' in row && row.configSetId === PLAIN;

const isOfPlainSet = ({ kind, configSet }: FileEvent): boolean => kind === 'restore' && (!configSet || configSet === PLAIN);
const filesOf = (events: readonly FileEvent[], moduleId: string): FileEvent[] =>
  events.filter((event) => isOfPlainSet(event) && !!event.module && appModuleKey(event.module) === appModuleKey(moduleId));

/** The file is in its place, now or since before the run. A try says the same of one that it would write. */
const isHere = ({ restoreStatus }: FileEvent): boolean => restoreStatus === 'restored' || restoreStatus === 'skipped_up_to_date';

/**
 * What the events of its files say of a set of plain files. With a reason of its own the engine wrote none of them, and
 * the reason stands. Nothing of such a set is ever put back during a run.
 */
function endedAs(row: ConfigResolution, events: readonly FileEvent[]): ConfigResolution {
  const { moduleId, status, reason } = row;
  if (reason) return row;
  // The contract: without a reason these were there already. Only plain files can lack in the save without one.
  if (!isPlainSet(row)) return status === 'skipped' ? { ...row, reason: 'already_up_to_date' } : row;
  const files = filesOf(events, moduleId);
  if (status === 'rollback_failed' || (status === 'failed' && files.some(isHere))) return { ...row, status: 'failed', cameInPart: true };
  if (status !== 'skipped' || files.length === 0) return row;
  if (files.some(isHere)) return { ...row, reason: 'already_up_to_date' };
  return files.every(({ restoreStatus }) => restoreStatus === 'skipped_missing_source') ? { ...row, reason: SOURCE_MISSING } : row;
}

/** The answer of a run, with the end that each set of plain files really had. */
export function withFileEnds<T extends { configResolutions?: ConfigResolution[]; appEvents?: readonly FileEvent[] }>(run: T): T {
  const { configResolutions, appEvents = [] } = run;
  return configResolutions?.some(({ reason }) => !reason)
    ? { ...run, configResolutions: configResolutions.map((row) => endedAs(row, appEvents)) } : run;
}

/** The files that did not come: those that the save does not have, and those that Endstate could not write. One without a name is ''. */
export interface LostFiles { missing: string[]; unwritten: string[]; /** What the engine says of each of the `unwritten`, or ''. */ said?: string[] }

const isFailed = ({ kind, restoreStatus }: FileEvent): boolean => kind === 'restore' && restoreStatus === 'failed';
/** The setup can go without the file, and the save does not have it. */
const isAbsent = ({ kind, restoreStatus }: FileEvent): boolean => kind === 'restore' && restoreStatus === 'skipped_missing_source';
/** The save does not have the file, by its state or by the code of its failure. */
export const isMissing = (event: FileEvent): boolean => isAbsent(event) || event.cause === SOURCE_MISSING;

export function lostFiles(moduleId: string, events: readonly FileEvent[]): LostFiles {
  const failed = filesOf(events, moduleId).filter(isFailed);
  const namesOf = (rows: FileEvent[]) => rows.map(({ file }) => file ?? '');
  const unwritten = failed.filter((event) => !isMissing(event));
  return { missing: namesOf(failed.filter(isMissing)), unwritten: namesOf(unwritten), said: unwritten.map(({ said = '' }) => said) };
}

/**
 * The files that did not come and that are of no set in the answer, first of all those that the setup writes itself. One of
 * these stands alone, so it is a loss also when the setup can go without it. Those of an app count together with its others.
 */
export function lostAlone<T extends FileEvent>(events: readonly T[], sets: ReadonlyArray<{ moduleId: string }>): T[] {
  const told = new Set(sets.map(({ moduleId }) => appModuleKey(moduleId)));
  return events.filter((event) => (event.module ? isFailed(event) && !told.has(appModuleKey(event.module)) : isFailed(event) || isAbsent(event)));
}

/** "“a.ini”", "“a.ini” and “b.ini”", "“a.ini” and 3 more". The names are from the setup, so they stand in quotes. */
export function listOfFiles(files: readonly string[]): string {
  const names = [...new Set(files.map((file) => quotedName(file)).filter(Boolean))];
  if (names.length === 0) return files.length === 1 ? 'one of its settings' : `${files.length} of its settings`;
  if (names.length === files.length && names.length <= 2) return names.join(' and ');
  return `${names[0]}${files.length > 1 ? ` and ${files.length - 1} more` : ''}`;
}

/** Why the files did not come, in whole sentences. A try writes nothing, so there Endstate only looked. */
export function lostFilesText({ missing, unwritten }: LostFiles, isTry: boolean): string {
  return [
    missing.length > 0 && `The save does not have ${listOfFiles(missing)}.`,
    unwritten.length > 0 && `Endstate could not ${isTry ? 'check' : 'write'} ${listOfFiles(unwritten)}.`,
  ].filter(Boolean).join(' ');
}
