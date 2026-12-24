/**
 * Settings that the person ticked, and that stay out because the person left an app out of the run.
 *
 * Invariant: a sentence gives an app left out as the reason only when bringing that app would bring the settings back.
 * So it never speaks for settings that the setup only claims for an app (the box brings those, and its text names
 * them), for settings that the engine does not restore any more, or for an app that is in the run.
 *
 * What was sent is not enough to know that they stayed out: engine 2.38 still restores them when the app is
 * already installed. The answer is not enough either: a run can stop before its list, and an engine need not
 * give a reason. So the rows of the answer decide. Where it has none, the sentence says only that they may be missing.
 */
import type { CommandWarning, ConfigResolution, EndstateApplyData, PortableSettingResult, RestoreEntryRow } from '@/types';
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
  restoreEntries?: readonly RestoreEntryRow[];
  configResolutions?: readonly ConfigResolution[];
}

/** The part of the engine's answer that says what came back. */
export interface SettingsAnswer {
  dryRun?: boolean;
  restoreEntries?: EndstateApplyData['restoreEntries'];
  configResolutions?: readonly ConfigResolution[];
  settings?: readonly PortableSettingResult[];
  warnings?: readonly CommandWarning[];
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

const plainName = (name: string | undefined): string => (name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The apps of the list with the module's name. The engine's map leaves out a program that has no settings to save any
 * more, so without this the app would say that such settings belong to no app in the list.
 */
function appsNamedLike(moduleId: string, { actions, displayNames }: SettingsPlan): string[] {
  const names = new Set([appModuleKey(moduleId), displayNames[moduleId]].map(plainName).filter(Boolean));
  return (actions ?? []).flatMap(({ id, name }) => (id && [id, name].some(text => names.has(plainName(text))) ? [id] : []));
}

/** These reasons concern the saved settings themselves, so no choice of apps changes them. */
const NO_APP_BRINGS = new Set(['config_set_missing', 'catalog_module_missing', 'unsupported_module_schema']);

/** The rows of a module that come back with its app. Undefined when the list has no row for the module. */
function rowsOfApp(
  moduleId: string,
  rows: readonly RestoreEntryRow[] | undefined,
  { configResolutions }: SettingsPlan,
): RestoreEntryRow[] | undefined {
  const all = (rows ?? []).filter(row => sameModule(row.module ?? row.claimedModule, moduleId));
  if (all.length === 0) return undefined;
  const lost = new Set(configResolutions?.flatMap(({ captureId, reason }) => (reason && NO_APP_BRINGS.has(reason) ? [captureId] : [])));
  return all.filter(row => row.module && !(row.captureId && lost.has(row.captureId)));
}

const preferencesOf = (moduleId: string, { preferences }: SettingsPlan): PortableSettingResult[] =>
  preferences.filter(setting => sameModule(setting.moduleId, moduleId));

/** Before the run: what can stay out. Whether it does depends on the engine and on what is installed. */
export function settingsThatCanStayOut(plan: SettingsPlan): string[] {
  const { onlyAppIds } = plan;
  if (!onlyAppIds) return [];
  const names: string[] = [];
  let ofNoListedApp = false;
  for (const moduleId of new Set(plan.ticked)) {
    if (rowsOfApp(moduleId, plan.restoreEntries, plan)?.length === 0 && preferencesOf(moduleId, plan).length === 0) continue;
    const known = ownersOf(moduleId, plan);
    const owners = known.length > 0 ? known : appsNamedLike(moduleId, plan);
    if (owners.length === 0) ofNoListedApp = true;
    else if (owners.some(id => !onlyAppIds.includes(id))) names.push(nameOf(moduleId, plan));
  }
  return [
    ...(names.length > 0
      ? [`You leave out ${joinPhrases(names)}. ${names.length === 1 ? 'Its' : 'Their'} ticked settings can stay out. If they do, the result names them.`]
      : []),
    ...(ofNoListedApp ? ['You leave out an app. Ticked settings that belong to no app in the list can stay out too.'] : []),
  ];
}

type Files = 'none' | 'came' | 'out' | 'part' | 'unknown';

/** What happened to the files of a module that come back with its app. */
function filesOf(moduleId: string, plan: SettingsPlan, answer: SettingsAnswer, owners: readonly string[]): Files {
  const ofPreview = rowsOfApp(moduleId, plan.restoreEntries, plan);
  const ofAnswer = rowsOfApp(moduleId, answer.restoreEntries, plan);
  // No app brings them, or their app is in the run. Then an app left out is not the reason, and another text gives it.
  if ((ofAnswer ?? ofPreview)?.length === 0) return 'none';
  if (owners.some(id => plan.onlyAppIds?.includes(id))) return ofAnswer ?? ofPreview ? 'came' : 'none';
  const rows = ofAnswer?.filter(row => row.selected !== undefined).map(row => row.selected === false) ?? [];
  const out = rows.length > 0
    ? rows
    : (answer.configResolutions ?? []).filter(row => sameModule(row.moduleId, moduleId)).map(row => row.reason === 'restore_filtered');
  if (out.length > 0) return out.every(Boolean) ? 'out' : out.includes(true) ? 'part' : 'came';
  const named = appsNamedLike(moduleId, plan);
  // Without a list, only an app that is left out for certain can be the reason.
  if (owners.length === 0 && (named.length === 0 || named.some(id => plan.onlyAppIds?.includes(id)))) return 'none';
  return ofPreview || preferencesOf(moduleId, plan).length === 0 ? 'unknown' : 'none';
}

/** The engine gives its own reason for a module whose captured sets it does not restore, so an app left out is not it. */
function hasOtherReason(moduleId: string, { warnings, restoreEntries }: SettingsAnswer): boolean {
  const rows = (restoreEntries ?? []).filter(row => sameModule(row.module ?? row.claimedModule, moduleId));
  return rows.length > 0 && rows.every(row => row.type === 'config-set')
    && !!warnings?.some(({ code, moduleId: id }) => code === 'restore_entries_not_selected' && sameModule(id, moduleId));
}

/**
 * After the run: the ticked settings that stayed out because their app is not on this computer. A preview gives the
 * same reason for an app that the run installs first, so it says nothing there.
 */
export function settingsWithoutApp(
  ticked: readonly string[],
  answer: SettingsAnswer,
  displayNames: Readonly<Record<string, string>>,
): string[] {
  if (answer.dryRun) return [];
  const out = new Map<string, boolean>();
  for (const moduleId of new Set(ticked)) {
    if (hasOtherReason(moduleId, answer)) continue;
    const rows = (answer.configResolutions ?? []).filter(row => sameModule(row.moduleId, moduleId));
    const missing = rows.filter(row => row.status === 'skipped' && row.reason === 'target_not_detected');
    if (missing.length > 0) out.set(oneLine(displayNames[moduleId] || appModuleKey(moduleId)), missing.length < rows.length);
  }
  return [false, true].flatMap(some => {
    const names = [...out].flatMap(([name, part]) => (part === some ? [name] : []));
    if (names.length === 0) return [];
    const [app, it] = names.length === 1 ? ['this app', 'it'] : ['these apps', 'them'];
    return [`${some ? 'Some settings' : 'The settings'} of ${joinPhrases(names)} were not restored, because Endstate did not find ${app} on this computer. Install ${it}, start ${it} once, and set up again.`];
  });
}

/** After the run: one sentence for each kind of what the person ticked and did not get, with the reason and what to do. */
export function settingsLeftOut(plan: SettingsPlan, answer: SettingsAnswer): string[] {
  const { onlyAppIds } = plan;
  if (!onlyAppIds) return [];
  const groups = new Map<string, { known: boolean; some: boolean; appKnown: boolean; names: string[] }>();
  for (const moduleId of new Set(plan.ticked)) {
    if (hasOtherReason(moduleId, answer)) continue;
    const owners = ownersOf(moduleId, plan);
    const files = filesOf(moduleId, plan, answer, owners);
    // `--only` always limits the preferences, so what was sent tells whether they stayed out.
    const preferences = preferencesOf(moduleId, plan).map(({ appId, id }) =>
      !onlyAppIds.includes(appId) && !answer.settings?.some(setting => setting.appId === appId && setting.id === id));
    const known = files === 'out' || files === 'part' || preferences.includes(true);
    if (!known && files !== 'unknown') continue;
    const some = known && (files === 'part' || files === 'came' || files === 'unknown' || preferences.includes(false));
    const appKnown = owners.length > 0 && owners.every(id => !onlyAppIds.includes(id));
    const key = `${known}-${some}-${appKnown}`;
    const group = groups.get(key) ?? { known, some, appKnown, names: [] };
    group.names.push(nameOf(moduleId, plan));
    groups.set(key, group);
  }
  return [...groups.values()].map(({ known, some, appKnown, names }) => {
    const one = names.length === 1;
    const reason = appKnown ? `you left ${one ? 'that app' : 'those apps'} out` : 'you left out an app';
    const verb = known
      ? (answer.dryRun ? 'would not be' : 'were not')
      : (answer.dryRun ? 'might not be' : 'may not have been');
    const remedy = appKnown ? (one ? 'it' : 'those apps') : 'all apps';
    return `${some ? 'Some settings' : 'Settings'} of ${joinPhrases(names)} ${verb} restored, because ${reason}. To restore them, set up again with ${remedy}.`;
  });
}
