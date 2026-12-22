/**
 * What this app knows of a setup: what the setup itself said that it did, and what undos have put back since.
 * The app keeps it by run id for as long as it runs. After a restart nothing here says what a setup changed.
 */
import type { ApplyAction, ConfigResolution, EndstateRevertData, PortableSettingResult, RestoreResult } from '../types';
import { revertChanges } from './run-undo';
import { entriesOf } from './undo-refusal';

/** The setup's own result, as `apply` returned it, with `back`. */
export interface SetupRecord {
  actions?: ApplyAction[];
  settings?: PortableSettingResult[];
  restoreItems?: RestoreResult[];
  configResolutions?: Array<Pick<ConfigResolution, 'status' | 'captureId'>>;
  homeManager?: { activated?: boolean } | null;
  /** What answers of undos have proven to be as it was before the setup. appsTried: an undo of its apps ran, whatever came of it. */
  back?: { apps: boolean; appsTried?: boolean; files: string[] };
}

/**
 * back: as before the setup. stays: as the setup wrote it, for good. left: the answer says that it waits or was kept.
 * untold: the engine had nothing to put back, and no row says whether the setup changed it. unheard: no answer covers it.
 */
export type FileState = 'back' | 'stays' | 'left' | 'untold' | 'unheard';

/** An answer without its list still counts entries. Each of those is a file of its own. */
export const pathOf = ({ targetPath, id }: { targetPath: string; id: string }, index: number) => targetPath || id || `#${index}`;

/**
 * Where each file of a setup is after `answer`, an answer of `revert` about this setup. The rows of the setup's result
 * say which files it changed, in order. The entries of the revert say what became of each change, last change first.
 */
export function filesAfter(record?: SetupRecord, answer?: EndstateRevertData): Map<string, FileState> {
  const rows = record?.restoreItems ?? [];
  const entries = answer ? entriesOf(answer) : [];
  const unproven = record?.configResolutions?.filter(({ status }) => status === 'rollback_failed').map(({ captureId }) => captureId);
  // A set of settings that failed changed nothing, or the engine took all of it back and proved that. A single file has no such proof.
  const changed = ({ status, captureId }: RestoreResult) => status === 'restored' || (status === 'failed' && (!captureId || !!unproven?.includes(captureId)));
  const after = (path: string): FileState => {
    if (record?.back?.files.includes(path)) return 'back';
    // The rows that a revert has an entry for.
    const own = rows.filter((row) => row.target === path && (row.status === 'restored' || !row.captureId || changed(row)));
    const first = own.findIndex(changed);
    if (rows.some(({ target }) => target === path) && first < 0) return 'back';
    const told = entries.filter((entry, index) => pathOf(entry, index) === path);
    const entry = told[told.length - 1 - Math.max(first, 0)];
    if (!entry) return 'unheard';
    if (entry.status === 'pending' || entry.status === 'kept') return 'left';
    if (answer && revertChanges(answer).includes(entry)) return 'back';
    if (own[first]?.status === 'restored') return 'stays';
    return told.length > 1 ? 'unheard' : 'untold';
  };
  const files = new Map([...rows.map(({ target }) => target), ...entries.map(pathOf)].map((path) => [path, after(path)]));
  // A setup that had settings to restore lists its rows, even when there are none. Without that list, nothing is told.
  if (record?.configResolutions && !record.restoreItems) files.set('', 'unheard');
  return files;
}
