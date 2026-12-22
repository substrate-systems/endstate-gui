/** The settings part of a setup: which settings of the file the engine can bring back here. */
import type { ApplyAction, ConfigResolution, EndstateApplyData, PortableSettingResult, ProfileInspectionData, RestoreModuleRef } from '@/types';
import { allEntries } from './join-apps';
import { moduleNamesFromActions, namesModule } from './module-names';
import { appModuleKey, qualifiedModuleId, settingsKind } from './settings-kind';
import { plainName } from './setup-text';

/** The engine can bring this preference back, now or once the settings are switched on. */
export const isSelectableSetting = (setting: PortableSettingResult): boolean => setting.status === 'planned' || setting.reason === 'restore_disabled';

/** What the engine calls settings that it can bring back but not compare with the version of the app here. */
const UNVERIFIED = 'legacy_unverified';

/** The run brings back settings that the engine cannot compare with the version of the app here. */
export const isUnverified = (resolutions: readonly ConfigResolution[]): boolean => resolutions.some(item => item.resolution === UNVERIFIED && item.status !== 'failed');

/** What a skip can say of settings that still come back: nobody asked for them yet, or the person has to do something first. */
const NOT_FINAL = new Set(['restore_not_enabled', 'ambiguous_target_instance', 'app_running', 'already_up_to_date']);

/** `waits`: the app of these settings waits for the one-time setup of its installer. */
function canComeBack(item: ConfigResolution, waits: boolean): boolean {
  if (item.status === 'planned') return true;
  if (item.status !== 'skipped' || item.resolution === 'incompatible') return false;
  // The run can install the app first. For unverified settings the engine has already counted that.
  if (item.reason === 'target_not_detected') return item.resolution !== UNVERIFIED;
  // Without the installer the engine cannot look for the app. The run sets it up first, and then looks again.
  if (item.reason === 'target_detection_failed') return waits;
  return !item.reason || NOT_FINAL.has(item.reason);
}

/** What the engine says of the settings in a file. `moduleNames`: the names from its look into the file, by module key. */
export type SettingsAnswer = Pick<EndstateApplyData, 'restoreModulesAvailable' | 'configResolutions' | 'settings' | 'actions' | 'warnings'>
  & { moduleNames?: Readonly<Record<string, string>> };

/** The names of the settings in a file, by module key. */
export function moduleNamesFromInspection(inspection: Pick<ProfileInspectionData, 'settingsApps'>): Record<string, string> {
  return Object.fromEntries(inspection.settingsApps.flatMap(app => app.moduleIds.map(id => [appModuleKey(id), app.displayName])));
}

/** The engine speaks of settings here by their module ID alone. Its look into the file has the names. */
export function needsModuleNames(answer: SettingsAnswer): boolean {
  const named = new Set(answer.restoreModulesAvailable?.filter(module => module.displayName !== module.id).map(module => appModuleKey(module.id)));
  return !!answer.warnings?.some(warning => warning.code === 'config_not_carried')
    || [...answer.configResolutions ?? [], ...answer.settings ?? []].some(item => !!item.moduleId && !named.has(appModuleKey(item.moduleId)));
}

/** "desktop.example-clock" as words. The engine names a module in the same way when it has no name for it. */
function wordsOf(moduleId: string): string {
  const words = appModuleKey(moduleId).replace(/^[^.]*\./, '').replace(/[-_.]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Every module of settings that the engine speaks of, whether it can bring it back or not, with a name for the person. */
export function settingsNamed(answer: SettingsAnswer): RestoreModuleRef[] {
  const entries = allEntries(answer.actions) ?? [];
  const actionNames = moduleNamesFromActions(entries);
  const inspectedNames = new Map(Object.entries(answer.moduleNames ?? {}));
  const modules = new Map<string, RestoreModuleRef>();
  const add = (id: string, module?: RestoreModuleRef, appId?: string) => {
    const key = appModuleKey(id);
    if (modules.has(key)) return;
    const listed = module && module.displayName !== id ? module.displayName : undefined;
    // The file writes all of these, the ID too, so each passes through the one function for such names.
    const displayName = plainName(listed, inspectedNames.get(key), entries.find(entry => entry.id === (appId ?? key))?.name, actionNames.get(id), wordsOf(id), id);
    modules.set(key, { ...module, id, displayName });
  };
  for (const module of answer.restoreModulesAvailable ?? []) add(module.id, module);
  for (const item of answer.configResolutions ?? []) if (item.moduleId) add(item.moduleId);
  for (const item of answer.settings ?? []) if (item.moduleId) add(item.moduleId, undefined, item.appId);
  return [...modules.values()];
}

/**
 * The app of these settings waits for the one-time setup of its installer. When the engine does not say whose settings
 * they are, any waiting app can be the one: until that setup it cannot look for a single app of that installer.
 */
function waitsForSetup(moduleId: string, entries: readonly ApplyAction[]): boolean {
  if (settingsKind(moduleId) !== 'app') return false;
  const key = appModuleKey(moduleId);
  const own = entries.filter(entry => entry.id === key || (!!entry.mapping?.moduleId && appModuleKey(entry.mapping.moduleId) === key));
  return (own.length ? own : entries).some(entry => entry.reason === 'backend_unavailable');
}

/** The engine says that the files of these settings stay behind. It names the modules in the sentence, and in no field. */
const staysBehind = (answer: SettingsAnswer, moduleId: string): boolean => !!answer.warnings?.some(warning => (
  warning.code === 'config_not_carried' && (warning.moduleId === moduleId || namesModule(warning.message, qualifiedModuleId(moduleId)))
));

/**
 * The settings that the engine can bring back. It speaks of them in up to four places: a list, a row for each capture,
 * a row for each preference, and warnings. The list alone is not a yes: it can hold settings that a row or a warning
 * takes back. Settings that no place speaks of are not offered.
 */
export function settingsOffered(answer: SettingsAnswer | null): RestoreModuleRef[] {
  if (!answer) return [];
  const entries = allEntries(answer.actions) ?? [];
  const listed = new Set(answer.restoreModulesAvailable?.map(module => appModuleKey(module.id)));
  return settingsNamed(answer).filter(({ id }) => {
    const key = appModuleKey(id);
    if (answer.settings?.some(item => appModuleKey(item.moduleId) === key && isSelectableSetting(item))) return true;
    if (staysBehind(answer, id)) return false;
    const rows = answer.configResolutions?.filter(item => appModuleKey(item.moduleId) === key) ?? [];
    return rows.length ? rows.some(item => canComeBack(item, waitsForSetup(id, entries))) : listed.has(key);
  });
}

/**
 * What the person checked and unchecked, by module key. It holds only their own changes, so it stays right through
 * every new preview: settings that go and come back are as the person left them.
 */
export type SettingsChoice = Readonly<Record<string, boolean>>;

/**
 * The settings that the run brings back: of those on offer, the ones that the person checked, and all settings of apps
 * that they did not uncheck, also those that the engine cannot check. The choice to restore settings is the yes to
 * these, and says so. Settings that belong to no app change this computer itself, so a person checks them one by one.
 */
export function chosenSettings(answer: SettingsAnswer | null, choice: SettingsChoice): string[] {
  return settingsOffered(answer).map(module => module.id).filter(id => choice[appModuleKey(id)] ?? settingsKind(id) === 'app');
}

/** The choice after the person changed the boxes, so that `selected` is what is checked now. */
export function changeSettingsChoice(choice: SettingsChoice, answer: SettingsAnswer | null, selected: readonly string[]): SettingsChoice {
  const before = new Set(chosenSettings(answer, choice));
  const changed = settingsOffered(answer).map(module => module.id).filter(id => before.has(id) !== selected.includes(id));
  return { ...choice, ...Object.fromEntries(changed.map(id => [appModuleKey(id), selected.includes(id)])) };
}

/** The choice after the person took the restore back: nothing stays checked, and what they unchecked stays unchecked. */
export const withoutChecked = (choice: SettingsChoice): SettingsChoice => Object.fromEntries(Object.entries(choice).filter(([, checked]) => !checked));
