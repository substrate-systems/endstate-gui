/** What the history says about a setup. It says only what the file of the run has, and never how the computer is now. */

import { UNDO_LABEL } from './undo-copy';
import { formatCount } from './pluralize';
import { when } from './save-words';
import { undoneNote, type SetupDone, type TakesBack } from './setups-done';
import { isBundlePath } from './profile-extensions';
import { briefName, inBrief, plainName, saveNameIn } from './setup-text';
import { sourceName } from './source-names';

/** The save of a setup, as a word of a sentence. A save file goes without its ending. */
export const saveOf = ({ name }: Pick<SetupDone, 'name'>): string => {
  const file = plainName(name);
  return saveNameIn(isBundlePath(file) ? file.replace(/(?<=.)\.[^.]+$/, '') : file);
};

export const setupTitle = (setup: Pick<SetupDone, 'name'>): string => {
  const save = saveOf(setup);
  return save ? `Set up from ${save}` : 'Set up this computer';
};

/** The line below the title: when, how much, and what went back since. */
export function setupNote(setup: SetupDone, now: Date): string {
  const { at, installed, settingsOf, restored } = setup;
  const much = installed > 0 ? formatCount(installed, 'app') : settingsOf.length > 0 ? `settings of ${formatCount(settingsOf.length, 'app')}` : restored ? 'settings' : 'nothing new';
  return [when(at, now), much, undoneNote(setup)].filter(Boolean).join(', ');
}

/** What the undo of this setup leaves, or why there is none. */
export function setupStays({ apps, installed, restored, undone, runId }: SetupDone, back: TakesBack, onWindows: boolean): string | null {
  const stay = onWindows && installed > 0 ? 'The apps stay, and you can remove them in the Windows settings' : null;
  if (back) return back === 'settings' ? stay : null;
  if (undone) return stay;
  if (installed === 0 && apps && !restored) return 'Nothing was installed, so there is nothing to undo';
  // Without the name of the run, or in a file of an older Endstate, this screen does not know what can go back.
  if (!runId || restored === undefined) return `“${UNDO_LABEL}”, on the page with your saves, shows what can go back`;
  return stay && `There is no undo for this. ${stay}.`;
}

/** What the setup did, one line for each app. */
export function setupSteps({ apps = [], settingsOf }: SetupDone): Array<{ name: string; ref?: string; source?: string; note: string }> {
  // The save can have a name as the installer of the old computer wrote it, with the version that was there.
  const shown = inBrief(apps.map(({ name, ref, source }) => ({ name: plainName(name, ref), full: name, ref, source })));
  const names = new Set(shown.flatMap(({ name, full }) => [name, full]));
  return [
    ...shown.map(({ name, full, ref, source }) => ({
      name, ref, source,
      note: `Installed${source ? ` from ${sourceName(source)}` : ''}${settingsOf.some((one) => one === full || one === name) ? ', with its settings' : ''}`,
    })),
    ...settingsOf.filter((name) => !names.has(name) && !names.has(briefName(name))).map((name) => ({ name, note: 'Settings put in place' })),
  ].sort((a, b) => a.name.localeCompare(b.name));
}
