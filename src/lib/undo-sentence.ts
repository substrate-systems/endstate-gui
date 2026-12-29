/** What Undo brings back of a run with settings. The sentence and the lines that it speaks of come from one place. */
import type { RestoreEntryRow } from '@/types';
import { ownEntries, staysAfterUndo } from './restore-entries';
import { appModuleKey } from './settings-kind';

export interface RestoredParts {
  /** The rows that the run can write. */
  rows: readonly RestoreEntryRow[];
  /** The settings in the run. */
  modules: readonly string[];
  /** The run writes the setup's own files. */
  ownPart: boolean;
  /** The preview says that the run activates a Home Manager configuration. */
  homeManager: boolean;
  /** The engine cannot compare some of these settings with the version of their app here. */
  unverified: boolean;
}

export interface UndoWords {
  /** It stands on the screen. The rows that it speaks of are in a list behind a button, so the screen says beside it which list has some. */
  sentence: string;
  /** What the settings of apps write and Undo does not bring back. No other list has these rows. */
  rows: RestoreEntryRow[];
}

export function undoWords({ rows, modules, ownPart, homeManager, unverified }: RestoredParts): UndoWords {
  const chosen = new Set(modules.map(appModuleKey));
  const own = ownPart ? ownEntries(rows).filter(staysAfterUndo) : [];
  const ofApps = rows.filter((row) => !!row.module && chosen.has(appModuleKey(row.module)) && staysAfterUndo(row));
  // The files of an app can come with a Home Manager configuration, and then no row of the setup says so.
  if (homeManager && ![...own, ...ofApps].some(({ type }) => type === 'home-manager')) ofApps.unshift({ type: 'home-manager' });
  const stays = own.length > 0 || ofApps.length > 0;
  const backup = unverified ? 'Endstate cannot check that these settings fit the app versions here. It keeps a copy of what it replaces' : 'Settings are backed up first';
  if (!unverified && !stays) return { sentence: 'Yours are kept, so you can undo it.', rows: ofApps };
  const end = stays ? '. Undo does not bring back everything.' : ', and Undo brings it back.';
  return { sentence: `${backup}${end}`, rows: ofApps };
}
