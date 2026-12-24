/**
 * Settings that the person ticked, of an app that the person left out of the run.
 *
 * What was sent is not enough to know that they stayed out: engine 2.38 still restores them when the app is
 * already installed. The answer is not enough either: a run can stop before its list, and an engine need not
 * give a reason. So the rows of the answer decide, and what was sent decides where the answer has none.
 */
import type { ConfigResolution, EndstateApplyData, PortableSettingResult } from '@/types';
import { oneLine } from './restore-entries';
import { appModuleKey, joinPhrases } from './settings-kind';

/** What the preview showed and the person chose. */
export interface SettingsPlan {
  /** Module ids with a tick. */
  ticked: readonly string[];
  /** The apps of this run. Undefined when the run takes them all. */
  onlyAppIds: readonly string[] | undefined;
  actions: EndstateApplyData['actions'];
  /** Module id by package ref, or by app id for settings without a package. */
  configModuleMap: Readonly<Record<string, string>> | undefined;
  /** The preferences that the person can tick. */
  preferences: readonly PortableSettingResult[];
  displayNames: Readonly<Record<string, string>>;
}

/** The part of the engine's answer that says what came back. */
export interface SettingsAnswer {
  dryRun?: boolean;
  restoreEntries?: EndstateApplyData['restoreEntries'];
  configResolutions?: readonly ConfigResolution[];
  settings?: readonly PortableSettingResult[];
}

const sameModule = (a: string | undefined, b: string): boolean => !!a && appModuleKey(a) === appModuleKey(b);

/** The ids of the apps that a module's settings belong to, as far as the preview says. */
function ownersOf(moduleId: string, { actions, configModuleMap, preferences }: SettingsPlan): string[] {
  const keys = new Set(Object.entries(configModuleMap ?? {}).flatMap(([key, id]) => (sameModule(id, moduleId) ? [key.toLowerCase()] : [])));
  const apps = (actions ?? []).filter(({ id, ref, mapping }) =>
    (id && keys.has(id.toLowerCase())) || (ref && keys.has(ref.toLowerCase())) || sameModule(mapping?.moduleId, moduleId));
  return [...new Set([
    ...apps.flatMap(({ id }) => (id ? [id] : [])),
    ...preferences.filter(setting => sameModule(setting.moduleId, moduleId)).map(({ appId }) => appId),
  ])];
}

const nameOf = (moduleId: string, { displayNames, actions, preferences }: SettingsPlan): string => {
  const owner = preferences.find(setting => sameModule(setting.moduleId, moduleId))?.appId;
  return oneLine(displayNames[moduleId] || actions?.find(({ id }) => id === owner)?.name || appModuleKey(moduleId));
};

/** Before the run: what can stay out. Whether it does depends on the engine and on what is installed. */
export function settingsThatCanStayOut(plan: SettingsPlan): string[] {
  const { onlyAppIds } = plan;
  if (!onlyAppIds) return [];
  const names: string[] = [];
  let ofNoListedApp = false;
  for (const moduleId of new Set(plan.ticked)) {
    const owners = ownersOf(moduleId, plan);
    if (owners.length === 0) ofNoListedApp = true;
    else if (owners.some(id => !onlyAppIds.includes(id))) names.push(nameOf(moduleId, plan));
  }
  return [
    ...(names.length > 0
      ? [`You leave out ${joinPhrases(names)}. ${names.length === 1 ? 'Its' : 'Their'} ticked settings can stay out. If they do, the result names them.`]
      : []),
    ...(ofNoListedApp
      ? ['You leave out an app. Ticked settings that belong to no app in the list can stay out too. If they do, the result names them.']
      : []),
  ];
}

/** For each part of a module's settings that the answer or the request decides: true when it stayed out. */
function partsLeftOut(moduleId: string, owners: string[], plan: SettingsPlan, answer: SettingsAnswer): boolean[] {
  const only = plan.onlyAppIds ?? [];
  const preferences = plan.preferences.filter(setting => sameModule(setting.moduleId, moduleId)).map(({ appId, id }) =>
    !only.includes(appId) && !answer.settings?.some(setting => setting.appId === appId && setting.id === id));
  const rows = (answer.restoreEntries ?? [])
    .filter(row => sameModule(row.module ?? (row.type === 'config-set' ? row.claimedModule : undefined), moduleId) && row.selected !== undefined)
    .map(row => row.selected === false);
  if (rows.length > 0) return [...rows, ...preferences];
  const reasons = (answer.configResolutions ?? [])
    .filter(resolution => sameModule(resolution.moduleId, moduleId))
    .map(resolution => resolution.reason === 'restore_filtered');
  if (reasons.length > 0) return [...reasons, ...preferences];
  return preferences.length > 0 ? preferences : [!owners.some(id => only.includes(id))];
}

/** After the run: one sentence for each kind of what the person ticked and did not get, with the reason and what to do. */
export function settingsLeftOut(plan: SettingsPlan, answer: SettingsAnswer): string[] {
  if (!plan.onlyAppIds) return [];
  const groups = new Map<string, { some: boolean; appKnown: boolean; names: string[] }>();
  for (const moduleId of new Set(plan.ticked)) {
    const owners = ownersOf(moduleId, plan);
    const parts = partsLeftOut(moduleId, owners, plan, answer);
    if (!parts.includes(true)) continue;
    const some = parts.includes(false);
    const appKnown = owners.length > 0 && owners.every(id => !plan.onlyAppIds!.includes(id));
    const key = `${some}-${appKnown}`;
    const group = groups.get(key) ?? { some, appKnown, names: [] };
    group.names.push(nameOf(moduleId, plan));
    groups.set(key, group);
  }
  return [...groups.values()].map(({ some, appKnown, names }) => {
    const one = names.length === 1;
    const reason = appKnown ? `you left ${one ? 'that app' : 'those apps'} out` : 'you left out an app';
    const remedy = appKnown ? (one ? 'it' : 'those apps') : 'all apps';
    return `${some ? 'Some settings' : 'Settings'} of ${joinPhrases(names)} ${answer.dryRun ? 'would not be' : 'were not'} restored, because ${reason}. To restore them, set up again with ${remedy}.`;
  });
}
