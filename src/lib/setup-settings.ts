/** The settings part of a setup: one row for each module of settings, with its box or with the reason that it has none. */
import type { ApplyAction, ConfigResolution, EndstateApplyData, PortableSettingResult, ProfileInspectionData } from '@/types';
import { readBackendSetup } from './backend-setup';
import { allEntries, modulesOf, waitsForYes } from './join-apps';
import { moduleName, namesModule, spelledName } from './module-names';
import { appBoxes, isTicked, waitsForSetup, type SetupChoices } from './setup-choices';
import { START_REASONS, VERSION_REASONS, chooseVersion, type VersionQuestion } from './saved-versions';
import type { SetupAnswer } from './setup-look';
import { fitAdvice, knownReason, reasonText, saidSettings } from './setup-reasons';
import { appModuleKey, isModuleId, qualifiedModuleId, settingsKind } from './settings-kind';
import { plainName, quotedId } from './setup-text';
import { ownEntry } from './own-entry';
import { whyStays } from './settings-staying';

/** What the engine calls settings that it can bring back but not compare with the version of the app here. */
const UNVERIFIED = 'legacy_unverified';

/** The run brings back settings that the engine cannot compare with the version of the app here. */
export const isUnverified = (resolutions: readonly ConfigResolution[]): boolean => resolutions.some(item => item.resolution === UNVERIFIED && item.status !== 'failed');

/**
 * What a row can say of settings that still come back: the person has to do something first, the run looks again, or
 * two boxes write the same place and one of them can go.
 */
const NOT_FINAL = new Set([
  'not_checked', 'already_up_to_date', 'ambiguous_target_instance', 'app_running', 'process_observation_failed', 'target_collision', 'conflicting_handlers',
]);

/** What this app knows of the apps that one module of settings belongs to. */
interface Owners {
  /** The run gets the app first, when its box is ticked. An owner that no row names arrives with any app. */
  arrives: boolean;
  /** Until the one-time setup of its installer the engine cannot look for the app. */
  waits: boolean;
  /** No run can do that setup, so the app does not come before the person did it. */
  isBlocked: boolean;
  /** The app is not here, and its box is not ticked. */
  isLeftOut: boolean;
  /** The entries of the apps that are known to have these settings. */
  ids: string[];
}

/** Why the engine cannot bring this back. Undefined when it can. */
function whyNot(item: { status: string; reason?: string | null; resolution?: string; message?: string; remediation?: string | null }, owners: Owners): string | undefined {
  // The row asks for a version or for a first start, so it keeps its box, whatever the engine calls their fit now.
  if (item.status === 'planned' || item.status === 'present' || VERSION_REASONS.has(item.reason) || START_REASONS.has(item.reason)) return undefined;
  if (item.resolution !== 'incompatible') {
    if (!item.reason || NOT_FINAL.has(item.reason)) return undefined;
    // The engine finds the app only after the run installed it. For unverified settings it has already counted that,
    // except for an app that comes after the one-time setup.
    if (item.reason === 'target_not_detected' && (item.resolution === UNVERIFIED ? owners.waits : owners.arrives)) return undefined;
    if (item.reason === 'handler_unavailable' && owners.arrives) return undefined;
    if (item.reason === 'target_detection_failed' && owners.waits) return undefined;
    if (owners.isBlocked && ['target_not_detected', 'handler_unavailable', 'target_detection_failed'].includes(item.reason)) return 'Its app needs the one-time setup first.';
  }
  // The advice of the engine is a command here, so the row says what a person does.
  if (item.reason === 'app_not_in_setup') return `${knownReason(item.reason)} Install it, start it once, then set up again.`;
  return [reasonText(item.reason, item.message), item.reason && fitAdvice({ ...item, message: item.message })].filter(Boolean).join(' ') || 'These settings do not fit this computer.';
}

/**
 * The names of the settings in a file, by module key. The engine's lists have them from its own catalogue. Its look into
 * the file has them from the file, so only the IDs count there. An engine that names no module beside what a setup
 * writes is an older one, and then the ID gives the name of saved sets too.
 */
export function moduleNamesOf(answer: Pick<EndstateApplyData, 'restoreModulesAvailable' | 'restoreEntries'>, inspection?: Pick<ProfileInspectionData, 'settingsApps'>): Record<string, string> {
  return Object.fromEntries([
    ...(inspection?.settingsApps ?? []).flatMap(app => app.moduleIds.map(id => [appModuleKey(id), moduleName(id)])),
    ...(answer.restoreEntries ?? []).flatMap(({ module, displayName }) => (module && plainName(displayName) ? [[appModuleKey(module), displayName!]] : [])),
    ...(answer.restoreModulesAvailable ?? []).filter(({ id, displayName }) => displayName !== id).map(({ id, displayName }) => [appModuleKey(id), displayName]),
  ]);
}

/** These settings have a name only from their ID. What stays in the save has no names in the answer. */
export const lacksNames = (names: Readonly<Record<string, string>>, ids: readonly string[]): boolean => ids.some((id) => id && !names[appModuleKey(id)]);

/** A sentence of the engine names settings by their module ID, and they have no row. Its look into the file has these IDs. */
export const needsModuleNames = ({ warnings }: Pick<EndstateApplyData, 'warnings'>): boolean => !!warnings?.some(({ code }) => code === 'config_not_carried');

/** The settings of one module. */
export interface SettingsRow {
  id: string;
  displayName: string;
  /** How many files and values it writes, without its saved sets. */
  entries: number;
  /** What the engine says of each saved set. */
  captures: ConfigResolution[];
  /** What the engine says of each preference. */
  preferences: PortableSettingResult[];
  /** The engine can bring back at least a part of it, when its app is in the run. */
  works: boolean;
  /** Why this row has no box. */
  why?: string;
  /** A part of them stays in the save, whatever the person chooses, and why. */
  stays?: string;
  /** The entries of its apps, as far as they are known. */
  owners?: string[];
  ticked: boolean;
}

/**
 * Every module of settings that a row of the answer names, in the order of the setup. A row has a box unless nothing
 * of it can come back. Settings of an app that the person left out have none as long as the app is not here, and
 * their tick stays for the moment that the app is ticked again. The choice to restore settings is the yes to those of
 * apps, and says so. Settings that belong to no app change this computer itself, so a person ticks them one by one.
 */
export function settingsRows(answer: SetupAnswer | null, choices: SetupChoices): SettingsRow[] {
  if (!answer) return [];
  const entries = allEntries(answer.actions) ?? [];
  const boxes = appBoxes(answer);
  /** The run can do the one-time setup of a package manager, when the person says yes. */
  const canSetUp = readBackendSetup(answer.warnings).state === 'can-set-up';
  type Row = SettingsRow & { writes: boolean; isUnknown?: boolean };
  const modules = new Map<string, Row>();
  const rowOf = (id: string): Row => {
    const key = appModuleKey(id);
    const known = modules.get(key);
    if (known) return known;
    // The file can hold the ID, so it passes through the function for such texts.
    const displayName = plainName(ownEntry(answer.moduleNames, key), spelledName(id, entries), id);
    const row: Row = { id, displayName, entries: 0, captures: [], preferences: [], works: true, ticked: false, writes: false };
    modules.set(key, row);
    return row;
  };
  // A file that names a module which the catalogue does not confirm for it is the setup's own, so its box decides that
  // module. A saved set is never the setup's own.
  const written = (answer.restoreEntries ?? []).map(({ module, claimedModule, type }) => ({ type, isUnknown: !module, id: module || claimedModule }));
  const keysOf = (rows: typeof written) => new Set(rows.flatMap(({ id }) => (id ? [appModuleKey(id)] : [])));
  const known = keysOf(written.filter(({ type, isUnknown }) => !isUnknown || type === 'config-set'));
  const claimed = keysOf(written.filter(({ type, isUnknown }) => isUnknown && type !== 'config-set'));
  for (const item of answer.configResolutions ?? []) {
    const key = appModuleKey(item.moduleId ?? '');
    if (key && (known.has(key) || !claimed.has(key))) rowOf(item.moduleId).captures.push(item);
  }
  for (const item of saidSettings(answer.settings, answer.warnings)) if (item.moduleId) rowOf(item.moduleId).preferences.push(item);
  for (const { id, type, isUnknown } of written) {
    if (!id || (isUnknown && type !== 'config-set')) continue;
    const row = rowOf(id);
    if (isUnknown) row.isUnknown = true;
    else row.writes = true;
    if (type !== 'config-set') row.entries += 1;
  }
  for (const { moduleId } of answer.staying ?? []) if (moduleId) rowOf(moduleId);

  const ownersOf = (key: string, { preferences }: SettingsRow): Owners => {
    const appIds = new Set(preferences.map(({ appId }) => appId));
    const owns = (entry: ApplyAction) => !entry.standsFor
      && (entry.id === key || appIds.has(entry.id) || modulesOf(entry, answer).some(id => appModuleKey(id) === key));
    const known = entries.filter(owns);
    const isApart = settingsKind(key) !== 'app' || entries.some(({ standsFor }) => standsFor && appModuleKey(standsFor) === key);
    const apps = known.length || isApart ? known : entries;
    const own = boxes.filter(box => box.rows.some(row => allEntries([row])!.some(owns)));
    const arrives = apps.some(entry => entry.status === 'to_install' || entry.reason === 'not_checked' || waitsForYes(entry) || (canSetUp && waitsForSetup(entry)));
    return {
      arrives,
      waits: canSetUp && apps.some(waitsForSetup),
      isBlocked: !arrives && known.some(waitsForSetup),
      ids: known.map(({ id }) => id),
      isLeftOut: own.length > 0 && !own.some(box => isTicked(box, choices)) && !known.some(({ status }) => status === 'present' || status === 'installed'),
    };
  };
  /**
   * The engine says that the files of these settings stay behind. An engine without `staying` names the modules in no field,
   * so an ID in the sentence stands for one. This is the one place that looks into a sentence, and a field goes before it.
   */
  const staysBehind = (id: string): string | undefined => {
    const said = answer.staying ? undefined : answer.warnings?.find(({ code, moduleId, message }) => code === 'config_not_carried'
      && (moduleId ? appModuleKey(moduleId) === appModuleKey(id) : namesModule(message, qualifiedModuleId(id))));
    return said && 'These settings are not carried to this system.';
  };

  return [...modules].map(([key, { writes, isUnknown, ...row }]) => {
    const owners = ownersOf(key, row);
    const preferences = row.preferences.map(item => whyNot(item, owners));
    const captures = row.captures.map(item => whyNot(item, owners));
    // Of a saved set of an app in no catalogue the engine says only that it found no app. No app of the setup changes that.
    // The catalogue has no name for them, and one from the setup or from its ID could pass for another app.
    const isNameless = isUnknown && !writes;
    const stays = whyStays(answer.staying, row.id);
    const files = staysBehind(row.id) ?? (isNameless ? `This version of Endstate does not know them. The setup calls them ${quotedId(row.id)}.`
      : captures.length ? (captures.includes(undefined) ? undefined : captures[0]) : writes ? undefined : [preferences[0], stays].filter(Boolean).join(' ') || undefined);
    const obstacle = !isModuleId(row.id) || key === answer.ownWord ? 'Its “id” in the setup file is unclear.'
      : preferences.includes(undefined) ? undefined : files;
    const why = obstacle ?? (owners.isLeftOut ? 'Its app is not ticked.' : undefined);
    return { ...row, ...(isNameless ? { displayName: 'Unknown settings' } : {}), works: !obstacle, ...(why ? { why } : {}), ...(stays && !obstacle ? { stays } : {}), ...(owners.ids.length > 0 ? { owners: owners.ids } : {}), ticked: !why && (ownEntry(choices.settings, key) ?? settingsKind(row.id) === 'app') };
  });
}

/** The choices after the person changed the boxes of these rows, so that `selected` is what is ticked now. */
export function tickSettings(choices: SetupChoices, rows: readonly SettingsRow[], selected: readonly string[]): SetupChoices {
  const changed = rows.filter(row => !row.why && row.ticked !== selected.includes(row.id));
  return { ...choices, settings: { ...choices.settings, ...Object.fromEntries(changed.map(({ id }) => [appModuleKey(id), selected.includes(id)])) } };
}

/** The choices after the person chose which saved version of these settings goes where. */
export function pickVersion(choices: SetupChoices, { id, captures }: SettingsRow, question: VersionQuestion, optionId?: string): SetupChoices {
  const key = appModuleKey(id);
  const picked = chooseVersion(captures, ownEntry(choices.versions, key), question, optionId);
  const others = Object.entries(choices.versions ?? {}).filter(([other]) => other !== key);
  return { ...choices, versions: Object.fromEntries(picked ? [...others, [key, picked]] : others) };
}

/** The choices after the person took the restore back: nothing stays ticked, and what they unticked stays unticked. */
export const withoutRestore = (choices: SetupChoices): SetupChoices => ({
  ...choices, own: undefined, restores: false, settings: Object.fromEntries(Object.entries(choices.settings).filter(([, ticked]) => !ticked)),
});
