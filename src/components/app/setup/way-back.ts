import { UNDO_LABEL } from '@/lib/undo-copy';
import { entriesOf } from '@/lib/join-apps';
import { joinPhrases } from '@/lib/settings-kind';
import type { AppRow } from './app-rows';
import { countRows, type SetupGroup } from './rows';

/**
 * `button`: the words of the undo. `isPage`: it opens the page that looks at every setup, so it promises nothing of this one.
 * `text`: what the undo leaves, where else a way back is, or that there is none.
 */
export interface WayBack { button?: string; isPage?: boolean; text?: string }

/** The page with the saves has an undo that looks at every setup, also at one that ended without an answer. */
const UNDO_CHANGES = `“${UNDO_LABEL}”, on the page with your saves, shows what can go back`;
export const REMOVE_APPS = 'you can remove them in the Windows settings';

/** Before a run on a computer where no undo takes these back. */
export const undoLeaves = (kinds: readonly string[]): string => `An undo leaves ${joinPhrases(kinds)} here.`;

// nosemgrep: ep-word-set-hint-js -- groups of this screen, not free text
const LEAVES_APP: ReadonlySet<SetupGroup> = new Set(['installed', 'restart', 'flawed', 'unclear']);
/** The run brought this app, or may have. One that was here already can wait for a restart too. */
export const isLeftByRun = ({ group, action }: AppRow): boolean =>
  LEAVES_APP.has(group) && !(action.status === 'present' && entriesOf(action).every(({ status }) => status !== 'installed'));

/** The undo of this run, the undo of its settings alone, or the page that looks at every setup. */
export type Undoes = 'run' | 'settings' | 'page' | null;

interface Ending {
  rows: readonly AppRow[];
  /** How many extensions and tools the run added. */
  added?: number;
  /** A try, which changes nothing. */
  dryRun?: boolean;
  /** What became of the one-time setup of a package manager after a yes to it. Undo does not take it back. */
  oneTime?: 'done' | 'unknown';
  /** Nobody knows how all of it ended. */
  isUnclear: boolean;
  onWindows: boolean;
  undoes: Undoes;
  /** The engine here can take apps back, when it knows the run. */
  canRemoveApps: boolean;
}

/** Every end of a run names the way back that is there, or says that there is none. */
export function wayBack({ rows, added = 0, dryRun, oneTime, isUnclear, onWindows, undoes, canRemoveApps }: Ending): WayBack {
  if (dryRun) return {};
  if (undoes === 'run') return { button: 'Undo this setup' };
  const { installed, restart, flawed, unclear } = countRows(rows.filter(isLeftByRun));
  const isHere = installed + restart + flawed > 0;
  const mayBeHere = isUnclear || unclear > 0;
  const apps = onWindows ? `The apps stay, and ${REMOVE_APPS}` : 'The apps stay';
  const stay = added === 0 ? apps : isHere || mayBeHere ? `${apps}. The extensions and tools stay too` : 'The extensions and tools stay';
  if (undoes) {
    const isPage = undoes === 'page';
    return { button: isPage ? UNDO_LABEL : 'Undo the settings', isPage, ...((isHere || unclear > 0 || added > 0) && !canRemoveApps ? { text: stay } : {}) };
  }
  if (mayBeHere) return { text: noAnswer(onWindows) };
  if (!isHere && added === 0) return { text: !oneTime ? 'Nothing was installed, so there is nothing to undo' : `No app was installed, so there is none to undo${oneTime === 'done' ? '. The one-time setup stays on this computer.' : ''}` };
  if (onWindows) return { text: isHere ? stay : `There is no undo for this. ${stay}` };
  return { text: canRemoveApps ? UNDO_CHANGES : `There is no undo for this. ${stay}` };
}

/** The way back after a run that ended without an answer. `hasButton`: the page that says it has the button too. */
export function noAnswer(onWindows: boolean, hasButton = false): string {
  const way = hasButton ? `“${UNDO_LABEL}” shows what can go back` : UNDO_CHANGES;
  return onWindows ? `${way}. Apps stay, and ${REMOVE_APPS}.` : way;
}
