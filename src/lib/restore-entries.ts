/** The files of a setup that belong to no app's settings. A restore leaves them out unless the person ticks them. */
import type { CommandWarning, EndstateApplyData, RestoreEntryRow, RestoreModuleRef } from '@/types';
import { appModuleKey, isModuleId } from './settings-kind';

/** The rows that a filter of modules leaves out. A `config-set` row always goes with its settings. */
export function rowsOutsideAppSettings(rows: readonly RestoreEntryRow[] | undefined): RestoreEntryRow[] {
  return (rows ?? []).filter(row => !row.module && row.type !== 'config-set');
}

const letters = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The name of an app can be a text of the setup, and a tick writes the files of the module. So the name stands
 * alone only when it holds the module's own name; otherwise the module's name stands beside it.
 */
function setName(id: string, appName: string): string {
  const own = id.slice(id.indexOf('.') + 1);
  if (!appName) return own;
  return letters(appName).includes(letters(own)) ? appName : `${appName} (${own})`;
}

/**
 * The modules whose settings the person can choose. The engine's own list counts only plain restore entries, so a
 * module of which the setup holds only captured sets is not in it. Its `config-set` rows name it.
 */
export function offeredModules(
  data: Pick<EndstateApplyData, 'restoreModulesAvailable' | 'restoreEntries' | 'actions' | 'configModuleMap'> | undefined,
): RestoreModuleRef[] | undefined {
  const listed = data?.restoreModulesAvailable;
  const known = new Set((listed ?? []).map(({ id }) => appModuleKey(id)));
  const sets: RestoreModuleRef[] = [];
  for (const { type, module: id } of data?.restoreEntries ?? []) {
    if (type !== 'config-set' || !isModuleId(id) || known.has(appModuleKey(id))) continue;
    known.add(appModuleKey(id));
    const app = data?.actions?.find(({ ref, mapping }) =>
      mapping?.moduleId === id || (!!ref && data.configModuleMap?.[ref] === id));
    sets.push({ id, displayName: setName(id, oneLine(app?.name ?? '')) });
  }
  return sets.length > 0 ? [...(listed ?? []), ...sets] : listed;
}

/** The apps of captured sets that this engine has no definition for. No choice brings these, so the screen says so. */
export function unknownSetNames(
  rows: readonly RestoreEntryRow[] | undefined,
  displayNames: Readonly<Record<string, string>>,
): string[] {
  return claimedAppNames((rows ?? []).filter(row => row.type === 'config-set' && !row.module), displayNames);
}

/** The names of the apps that the rows say they come from, each once. */
export function claimedAppNames(
  rows: readonly RestoreEntryRow[],
  displayNames: Readonly<Record<string, string>>,
): string[] {
  const names = rows.flatMap(({ claimedModule: id }) => (id ? [oneLine(displayNames[id] ?? appModuleKey(id))] : []));
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/** The setup wrote this text: control characters and line breaks must not change how the screen reads. */
export const oneLine = (text: string): string => text.replace(/[\p{C}\s]+/gu, ' ').trim();

const FILE_TYPES = new Set(['copy', 'append', 'merge-json', 'merge-ini', 'home-manager-file']);

/** A path that starts at a disk, a home folder or a variable, or that climbs out of the setup's own folder. */
const isOutsideSetup = (path: string): boolean => /^[\\/~%$]|^[a-z]:|(^|[\\/])\.\.([\\/]|$)/i.test(path);

/** Where a row writes, and what else to know before a person ticks it. */
export function describeEntry(row: RestoreEntryRow): { place: string; notes: string[] } {
  const notes: string[] = [];
  const source = oneLine(row.sourceLeadsTo ?? row.source ?? '');
  if (row.type === 'home-manager') {
    notes.push('Home Manager configuration. It replaces the one you use now, and Undo does not bring it back');
  } else if (row.type === 'delete-glob') {
    notes.push(`Deletes files: ${oneLine(row.pattern ?? '') || 'unknown'}`);
  } else if (row.type === 'registry-set') {
    notes.push(`Windows setting. New value: ${oneLine(row.data ?? '') || 'empty'}`);
  } else if (row.type === 'registry-import') {
    notes.push('Windows settings from a file. This list does not name them');
  } else if (!FILE_TYPES.has(row.type)) {
    notes.push(`Type: ${oneLine(row.type)}`);
  } else if (row.folder) {
    notes.push('The whole folder');
  }
  if (row.type !== 'home-manager' && isOutsideSetup(source)) notes.push(`Copies from outside this setup: ${source}`);
  if (row.type === 'home-manager-file') notes.push('Undo does not bring back the file that was there');
  if (row.otherTarget) notes.push(`Or: ${oneLine(row.otherTarget)}`);
  return { place: oneLine(row.target ?? '') || source || 'Unknown place', notes };
}

/**
 * The engine's advice for this warning is a command-line option. The screen says it in words that fit the box.
 * A warning about one module gives the engine's reason for holding its files back, so it stays as it is.
 */
export function plainRestoreWarnings(
  warnings: CommandWarning[] | undefined,
  rows: readonly RestoreEntryRow[] | undefined,
  displayNames: Readonly<Record<string, string>>,
): CommandWarning[] | undefined {
  const leftOut = warnings?.filter(warning => warning.code === 'restore_entries_not_selected');
  const held = new Set(leftOut?.map(warning => warning.moduleId));
  return warnings?.map(warning => {
    if (!leftOut?.includes(warning) || warning.moduleId) return warning;
    const names = claimedAppNames(rowsOutsideAppSettings(rows).filter(row => !held.has(row.claimedModule ?? '')), displayNames);
    return {
      ...warning,
      message: `Some files of this setup were not restored${names.length ? ` (${names.join(', ')})` : ''}, because the box “Restore these too” was not ticked. To restore them, set up again and tick it.`,
    };
  });
}
