/** What the history says about a setup. It says only what the file of the run has, and never how the computer is now. */

import { countAdditions, isExtension, programOf } from './additions';
import { UNDO_LABEL } from './undo-copy';
import { formatCount } from './pluralize';
import { when } from './save-words';
import type { ScheduleNotice } from './schedule-notices';
import { canOpenAgain, changedNothing, undoneNote, type SetupDone, type TakesBack } from './setups-done';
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
  const { at, installed, additions = [], settingsOf, restored, unfinished } = setup;
  const added = additions.length > 0 && countAdditions(additions);
  const much = installed > 0 || added ? [installed > 0 && formatCount(installed, 'app'), added].filter(Boolean).join(' and ') : settingsOf.length > 0 ? `settings of ${formatCount(settingsOf.length, 'app')}` : restored ? 'settings' : restored === undefined && unfinished ? null : 'nothing new';
  const gone = undoneNote(setup);
  return [when(at, now), much, !gone && unfinished && 'not finished'].filter(Boolean).join(', ') + (gone ? `. ${gone[0].toUpperCase()}${gone.slice(1)}` : '');
}

/** The line of the start page for a setup whose end nobody saw. */
export function cutOffNotice(setup: SetupDone, canSee: boolean): ScheduleNotice {
  const save = saveOf(setup);
  return { id: 'setup', tone: 'warn', text: `The setup${save ? ` from ${save}` : ''} did not finish`, at: setup.at, act: canSee ? 'history' : undefined };
}

/** What the undo of this setup leaves, or why there is none. */
export function setupStays(setup: SetupDone, back: TakesBack, onWindows: boolean): string | null {
  const { installed, additions = [], restored, undone, runId } = setup;
  const canLook = `“${UNDO_LABEL}”, on the page with your saves, shows what can go back`;
  if (canOpenAgain(setup)) {
    // Without their switch, no settings came. On Windows nothing else can go back.
    const isOnlyApps = restored === false && (onWindows || !!runId);
    return [
      !back && isOnlyApps && onWindows && 'There is no undo for this',
      `${setup.saveIsThere ? 'Open the save again' : 'Choose the save'} to bring the rest`, 'What is here is left alone',
      restored !== false && 'Some settings may have come back already',
      !back && !isOnlyApps && canLook,
    ].filter(Boolean).join('. ');
  }
  const stay = !onWindows || installed + additions.length === 0 ? null : [
    installed > 0 && 'The apps stay, and you can remove them in the Windows settings', additions.length > 0 && `The extensions and tools stay${installed > 0 ? ' too' : ''}`,
  ].filter(Boolean).join('. ');
  if (back) return back === 'settings' ? stay : null;
  if (undone) return stay;
  if (changedNothing(setup)) return 'Nothing was installed, so there is nothing to undo';
  // Without the name of the run, or in a file of an older Endstate, this screen does not know what can go back.
  if (!runId || restored === undefined) return canLook;
  return stay && `There is no undo for this. ${stay}.`;
}

/** What the setup did, one line for each app. `gone` is the part of the note that an undo took back. */
export function setupSteps({ apps = [], additions = [], settingsOf, undone, undoneAs, undoneLeft = [] }: SetupDone): Array<{ name: string; ref?: string; source?: string; note: string; gone?: string; /** An extension or a tool has no icon. */ isAddition?: true }> {
  // After an undo that left something, this file does not say of which app.
  const back = undoneAs ? undefined : undone;
  // A name that is no app of this setup is a file, and nobody knows whose.
  const allLeft = undoneLeft.some((name) => !settingsOf.includes(name));
  const settingsBack = (name: string) => !allLeft && !undoneLeft.includes(name);
  // The save can have a name as the installer of the old computer wrote it, with the version that was there.
  const shown = inBrief(apps.map(({ name, ref, source }) => ({ name: plainName(name, ref), full: name, ref, source })));
  const names = new Set(shown.flatMap(({ name, full }) => [name, full]));
  return [
    ...shown.map(({ name, full, ref, source }) => {
      const installed = `Installed${source ? ` from ${sourceName(source)}` : ''}`;
      const owner = settingsOf.find((one) => one === full || one === name);
      const settings = owner !== undefined ? 'with its settings' : '';
      const isBack = owner === undefined || settingsBack(owner);
      const note = [installed, settings].filter(Boolean).join(', ');
      return { name, ref, source, note, gone: { all: isBack ? note : installed, apps: installed, settings: (isBack && settings) || undefined }[back!] };
    }),
    ...additions.map((row) => {
      const note = `Installed ${isExtension(row) ? 'in' : 'with'} ${programOf(row)}`;
      return { name: plainName(row.name), isAddition: true as const, note, gone: back && back !== 'settings' ? note : undefined };
    }),
    ...settingsOf.filter((name) => !names.has(name) && !names.has(briefName(name))).map((name) => ({ name, note: 'Settings put in place', gone: back && back !== 'apps' && settingsBack(name) ? 'Settings put in place' : undefined })),
  ].sort((a, b) => a.name.localeCompare(b.name));
}
