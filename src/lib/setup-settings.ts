/** The settings part of a setup: which settings of the file the engine can bring back here. */
import type { ConfigResolution, EndstateApplyData, PortableSettingResult, RestoreModuleRef } from '@/types';
import { allEntries } from './join-apps';
import { moduleNamesFromActions } from './module-names';
import { appModuleKey, settingsKind } from './settings-kind';
import { plainName } from './setup-text';

/** The engine can bring this preference back, now or once the settings are switched on. */
export const isSelectableSetting = (setting: PortableSettingResult): boolean => setting.status === 'planned' || setting.reason === 'restore_disabled';

/** What the engine calls settings that it can bring back but not compare with the version of the app here. */
const UNVERIFIED = 'legacy_unverified';

/** The run brings back settings that the engine cannot compare with the version of the app here. */
export const isUnverified = (resolutions: readonly ConfigResolution[]): boolean => resolutions.some(item => item.resolution === UNVERIFIED && item.status !== 'failed');

/** What a skip can say of settings that still come back: nobody asked for them yet, or the person has to do something first. */
const NOT_FINAL = new Set(['restore_not_enabled', 'restore_filtered', 'ambiguous_target_instance', 'app_running', 'already_up_to_date']);

/** `waiting`: an app of the run waits for the one-time setup of its installer. */
function canComeBack(item: ConfigResolution, waiting: boolean): boolean {
  if (item.status === 'planned') return true;
  if (item.status !== 'skipped' || item.resolution === 'incompatible') return false;
  // The run can install the app first. For unverified settings the engine has already counted that.
  if (item.reason === 'target_not_detected') return item.resolution !== UNVERIFIED;
  // Without the installer the engine cannot look for the app. The run sets it up first, and then looks again.
  if (item.reason === 'target_detection_failed') return waiting;
  return !item.reason || NOT_FINAL.has(item.reason);
}

type Answer = Pick<EndstateApplyData, 'restoreModulesAvailable' | 'configResolutions' | 'settings' | 'actions'>;

const isWaiting = (answer: Answer): boolean => !!allEntries(answer.actions)?.some(entry => entry.reason === 'backend_unavailable');

/**
 * The settings that the engine offers to bring back. It sends its list on Windows only. Elsewhere it speaks of them in
 * a row for each capture and in single preferences, and says nothing about settings that it does not carry to another
 * system. That silence is a no, never a yes.
 */
export function settingsOffered(answer: Answer | null): RestoreModuleRef[] {
  if (!answer) return [];
  const modules = new Map((answer.restoreModulesAvailable ?? []).map(module => [appModuleKey(module.id), module]));
  const entries = allEntries(answer.actions) ?? [];
  const names = moduleNamesFromActions(entries);
  const add = (id: string, appId?: string) => {
    const key = appModuleKey(id);
    if (!modules.has(key)) modules.set(key, { id, displayName: entries.find(entry => entry.id === (appId ?? key))?.name || names.get(id) || key });
  };
  const waiting = isWaiting(answer);
  for (const item of answer.configResolutions ?? []) if (item.moduleId && canComeBack(item, waiting)) add(item.moduleId);
  for (const item of answer.settings ?? []) if (item.moduleId && isSelectableSetting(item)) add(item.moduleId, item.appId);
  return [...modules.values()].map(module => ({ ...module, displayName: plainName(module.displayName, module.id) }));
}

/**
 * What the choice to restore settings selects by itself: all settings of apps that the engine can bring back, also
 * those that it cannot check. That choice is the person's yes, and says so. Settings that belong to no app change this
 * computer itself, so a person ticks them one by one.
 */
export function defaultModules(answer: Answer | null): string[] {
  if (!answer) return [];
  const waiting = isWaiting(answer);
  return settingsOffered(answer).map(module => module.id).filter(id => {
    const rows = (answer.configResolutions ?? []).filter(item => appModuleKey(item.moduleId) === appModuleKey(id));
    return settingsKind(id) === 'app' && (!rows.length || rows.some(item => canComeBack(item, waiting)));
  });
}
