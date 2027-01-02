/** What the engine receives from a setup. A preview, a run, its retry and the check after it get their lists here, and nowhere else. */
import type { RunScope } from '@/types';
import { additionsView, type AdditionsView } from './additions';
import { buildOnlyFlagValue, buildRestoreFilterValue } from './apply-utils';
import { buildRestoreTargetArgs } from './config-restore';
import { allEntries } from './join-apps';
import { ownEntry } from './own-entry';
import { ownEntries } from './restore-entries';
import { standing } from './saved-versions';
import { appBoxes, isOwnTicked, isTicked, type SetupChoices } from './setup-choices';
import type { SetupAnswer } from './setup-look';
import { settingsRows } from './setup-settings';
import { plainName } from './setup-text';
import { appModuleKey } from './settings-kind';
import { canSelectById } from './unclear-ids';

/** The setup does something itself, so its box is on offer: it writes files, or it has checks on a network. */
export const hasOwnPart = (answer: SetupAnswer): boolean => ownEntries(answer.restoreEntries).length > 0 || answer.networkPaths.length > 0;

/** The extensions and tools for these lists. Without a list every app is in the run. */
export const additionsIn = (answer: Pick<SetupAnswer, 'actions' | 'additions'>, choices: SetupChoices, { onlyAppIds }: Pick<RunScope, 'onlyAppIds'>): AdditionsView =>
  additionsView(answer.additions ?? [], choices.additions, (id) => !onlyAppIds || onlyAppIds.includes(id), (id) => {
    const app = allEntries(answer.actions)?.find((entry) => entry.id === id);
    return app && plainName(app.name, app.ref);
  });

/**
 * What the person approved, from the rows on screen and their choices. An id is in the list only when a ticked box
 * approves it, or when the engine made its row for settings that the person chose. A chosen module is there as well:
 * its settings come also when its app is here and stays out of the run.
 */
export function runScope(answer: SetupAnswer | null, choices: SetupChoices): RunScope {
  if (!answer) return { everyApp: true, selectedModules: [] };
  const settings = choices.restores ? settingsRows(answer, choices).filter(({ ticked }) => ticked) : [];
  const modules = settings.map(({ id }) => id);
  const targets = settings.flatMap(({ id, captures }) => standing(captures, ownEntry(choices.versions, appModuleKey(id)))?.targets ?? []);
  const isOwnChosen = choices.restores && hasOwnPart(answer) && isOwnTicked(answer, choices);

  const entries = allEntries(answer.actions) ?? [];
  const known = [...new Set(entries.map(({ id }) => id))];
  const boxes = appBoxes(answer);
  const ticked = boxes.filter((box) => isTicked(box, choices));
  const chosen = new Set(modules.map(appModuleKey));
  const approved = new Set([
    ...ticked.flatMap((box) => [...box.ids]),
    ...entries.filter(({ standsFor }) => standsFor && chosen.has(appModuleKey(standsFor))).map(({ id }) => id),
  ]);
  const list = [...known.filter((id) => approved.has(id)), ...modules.filter((id) => !known.includes(id))];
  // The engine refuses an empty list, and a setup without a box has nothing that a list can keep out.
  const noList = !known.every(canSelectById) || (boxes.length === 0 && list.length === 0);
  const lists = noList ? {} : { onlyAppIds: list };
  const additions = additionsIn(answer, choices, lists).chosen.map(({ id }) => id);
  return {
    ...lists,
    // A no is still a no when the row has no box now.
    everyApp: ticked.length === boxes.length && [...choices.apps.values()].every((choice) => choice.ticked),
    selectedModules: modules,
    ...(isOwnChosen ? { ownWord: answer.ownWord } : {}),
    ...(targets.length > 0 ? { restoreTargets: targets } : {}),
    ...(additions.length > 0 ? { additions } : {}),
  };
}

/** The person chose settings, or what the setup does itself. */
export const restoresAny = ({ selectedModules, ownWord }: RunScope): boolean => selectedModules.length > 0 || !!ownWord;

/** Nothing is in this run, although the setup has apps. */
export const isEmptyScope = ({ onlyAppIds }: RunScope): boolean => onlyAppIds?.length === 0;

/** The person left an app out, and the engine takes no list from this setup. */
export const needsEveryApp = ({ onlyAppIds, everyApp }: RunScope): boolean => !onlyAppIds && !everyApp;

/** The arguments of a command for a scope. `verify` checks what the run restored, and nothing of it when that was nothing. */
export function scopeArgs(scope: RunScope, command: 'apply' | 'verify'): string[] {
  if (isEmptyScope(scope)) throw new Error('No app is selected. Select an app and try again.');
  if (needsEveryApp(scope)) throw new Error('Endstate cannot leave out apps of this setup. Select all apps and try again.');
  const chosen = buildRestoreFilterValue(scope.selectedModules, scope.ownWord);
  const filter = chosen ? ['--restore-filter', chosen] : [];
  const only = buildOnlyFlagValue(scope.onlyAppIds);
  const restore = command === 'verify' ? (filter.length ? [] : ['--no-restore'])
    : filter.length ? ['--enable-restore', ...buildRestoreTargetArgs(scope.restoreTargets ?? [])] : [];
  return [...restore, ...filter, ...(only ? ['--only', only] : [])];
}

/** What only a real run gets: a preview with this option would say of every other addition that nobody asked for it. */
export const additionArgs = ({ additions = [] }: RunScope): string[] => (additions.length > 0 ? ['--install-added', additions.join(',')] : []);
