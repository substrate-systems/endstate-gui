import { UNDO_LABEL } from '@/lib/undo-copy';
import { entriesOf } from '@/lib/join-apps';
import type { AppRow } from './app-rows';
import { countRows, type SetupGroup } from './rows';

/** `button`: the words of the undo that this run has. `text`: what it leaves, where else a way back is, or that there is none. */
export interface WayBack { button?: string; text?: string }

/** The page with the saves has an undo that looks at every setup, also at one that ended without an answer. */
const UNDO_CHANGES = `“${UNDO_LABEL}”, on the page with your saves, shows what can go back`;
const REMOVE_APPS = 'you can remove them in the Windows settings';

// nosemgrep: ep-word-set-hint-js -- groups of this screen, not free text
const LEAVES_APP: ReadonlySet<SetupGroup> = new Set(['installed', 'restart', 'flawed', 'unclear']);
/** The run brought this app, or may have. One that was here already can wait for a restart too. */
export const isLeftByRun = ({ group, action }: AppRow): boolean =>
  LEAVES_APP.has(group) && !(action.status === 'present' && entriesOf(action).every(({ status }) => status !== 'installed'));

interface Ending {
  rows: readonly AppRow[];
  /** A try, which changes nothing. */
  dryRun?: boolean;
  /** What became of the one-time setup of a package manager after a yes to it. Undo does not take it back. */
  oneTime?: 'done' | 'unknown';
  /** Nobody knows how all of it ended. */
  isUnclear: boolean;
  onWindows: boolean;
  /** The undo of the whole run: its apps and what it put back. */
  undoesRun: boolean;
  /** The undo of the settings alone. */
  undoesSettings: boolean;
  /** The engine here can take apps back, when it knows the run. */
  canRemoveApps: boolean;
  /** A second try ran after the first run, and each has an undo of its own. */
  hasEarlier?: boolean;
}

/** Every end of a run names the way back that is there, or says that there is none. */
export function wayBack({ rows, dryRun, oneTime, isUnclear, onWindows, undoesRun, undoesSettings, canRemoveApps, hasEarlier }: Ending): WayBack {
  if (dryRun) return {};
  if (undoesRun) return { button: 'Undo' };
  const { installed, restart, flawed, unclear } = countRows(rows.filter(isLeftByRun));
  const isHere = installed + restart + flawed > 0;
  const mayBeHere = isUnclear || unclear > 0;
  const stay = onWindows ? `The apps stay, and ${REMOVE_APPS}` : canRemoveApps ? UNDO_CHANGES : 'The apps stay';
  if (undoesSettings) return { button: 'Undo the settings', ...(hasEarlier ? { text: `This undoes your second try. ${UNDO_CHANGES}` } : isHere || unclear > 0 ? { text: stay } : {}) };
  if (mayBeHere) return { text: noAnswer(onWindows) };
  if (!isHere) return { text: !oneTime ? 'Nothing was installed, so there is nothing to undo' : `No app was installed, so there is none to undo${oneTime === 'done' ? '. The one-time setup stays on this computer.' : ''}` };
  return { text: canRemoveApps && !onWindows ? UNDO_CHANGES : `There is no undo for this. ${stay}.` };
}

/** The way back after a run that ended without an answer. */
export const noAnswer = (onWindows: boolean): string => (onWindows ? `${UNDO_CHANGES}. Apps stay, and ${REMOVE_APPS}.` : UNDO_CHANGES);
