/**
 * Which group a settings module belongs to, read from its module ID.
 *
 * The engine names every catalog module `<tier>.<name>`: the tier is the
 * catalog directory the module lives in (`modules/<tier>/` in the engine).
 * Modules of the `apps` tier hold an app's settings. Modules of any other tier
 * hold settings that belong to no app, and the engine never shows them as an
 * app. An ID without a tier comes from an engine that predates tiers, when
 * every module belonged to an app.
 */

export type SettingsKind = 'app' | 'windows' | 'desktop' | 'other';

// The engine's own name for its app tier (`modules.AppsTier`).
const APP_TIER = 'apps';
// The non-app tiers the engine catalog ships: `modules/windows-settings/`, and
// `modules/desktop/` for GNOME and KDE Plasma. The engine has no display label
// for a tier, so the GUI names these; a tier the GUI does not know still shows,
// as "Other settings".
const NON_APP_TIERS: ReadonlyMap<string, Exclude<SettingsKind, 'app'>> = new Map([
  ['windows-settings', 'windows'],
  ['desktop', 'desktop'],
]);

function moduleTier(moduleId: string): string | null {
  const dot = moduleId.indexOf('.');
  return dot > 0 ? moduleId.slice(0, dot) : null;
}

/**
 * Whether a text can be the ID of a settings module. A setup can write any text where its module ID belongs, and
 * the engine takes a list with commas, so only such an ID may stand in one. A reserved word of the engine starts
 * with `_` and is no ID.
 */
export function isModuleId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id);
}

export function settingsKind(moduleId: string): SettingsKind {
  const tier = moduleTier(moduleId.trim());
  if (tier === null || tier === APP_TIER) return 'app';
  return NON_APP_TIERS.get(tier) ?? 'other';
}

/**
 * The key that matches one app module across engine sources: some sources
 * qualify an app module (`apps.vscode`) and others do not (`vscode`). Modules
 * of other tiers are always qualified, so their full ID is the key.
 */
/** What settings are called that belong to no app on the list. They have a tile of their own after all apps, and count as none. */
export const WITHOUT_APP = 'Settings without their app';

export function appModuleKey(moduleId: string): string {
  const prefix = `${APP_TIER}.`;
  return moduleId.startsWith(prefix) ? moduleId.slice(prefix.length) : moduleId;
}

/** The ID as the engine writes it in a sentence: an app module has its tier there. */
export const qualifiedModuleId = (moduleId: string): string => (moduleTier(moduleId) === null ? `${APP_TIER}.${moduleId}` : moduleId);

/**
 * User-facing names for the settings groups that belong to no app. `entry`
 * names one restore entry of such a module: a Windows or desktop settings module
 * restores single values, not files.
 */
export const SETTINGS_GROUP_COPY: Record<Exclude<SettingsKind, 'app'>, {
  heading: string;
  singular: string;
  plural: string;
  entry: { singular: string; plural: string };
}> = {
  windows: {
    heading: 'Windows settings',
    singular: 'Windows setting',
    plural: 'Windows settings',
    entry: { singular: 'value', plural: 'values' },
  },
  desktop: {
    heading: 'Desktop settings',
    singular: 'desktop setting',
    plural: 'desktop settings',
    entry: { singular: 'value', plural: 'values' },
  },
  other: {
    heading: 'Other settings',
    singular: 'other setting',
    plural: 'other settings',
    entry: { singular: 'entry', plural: 'entries' },
  },
};

/** The non-app groups in the order every screen lists them. */
// nosemgrep: ep-word-set-hint-js -- the groups of this app, not free text
export const NON_APP_SETTINGS_KINDS = ['windows', 'desktop', 'other'] as const;

export function countSettingsPhrase(kind: Exclude<SettingsKind, 'app'>, count: number): string {
  const copy = SETTINGS_GROUP_COPY[kind];
  return `${count} ${count === 1 ? copy.singular : copy.plural}`;
}

/**
 * One id per setting of these modules, so the settings phrases count settings
 * and not the modules that hold them. `rows` is how many settings the engine
 * lists for a module; a module it lists none for leaves one id.
 */
export function settingIdsOfModules(
  moduleIds: readonly string[],
  rows: ReadonlyMap<string, number>,
): string[] {
  return moduleIds.flatMap((id) => Array<string>(rows.get(id) ?? 1).fill(id));
}

/** Joins phrases as an English list: "a", "a and b", "a, b and c". */
export function joinPhrases(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * One count phrase per settings group, so no number mixes app settings with
 * settings that belong to no app: ["40 app settings", "7 Windows settings"].
 * A profile with app settings only keeps the plain ["40 settings"].
 */
export function settingsModulesParts(moduleIds: readonly string[]): string[] {
  const appCount = moduleIds.filter((id) => settingsKind(id) === 'app').length;
  const nonAppParts = NON_APP_SETTINGS_KINDS
    .map((kind) => ({ kind, count: moduleIds.filter((id) => settingsKind(id) === kind).length }))
    .filter(({ count }) => count > 0)
    .map(({ kind, count }) => countSettingsPhrase(kind, count));
  const settingsWord = appCount === 1 ? 'setting' : 'settings';
  if (nonAppParts.length === 0) return [`${appCount} ${settingsWord}`];
  return [...(appCount > 0 ? [`${appCount} app ${settingsWord}`] : []), ...nonAppParts];
}

/** The groups of `settingsModulesParts` as one list: "40 app settings and 7 Windows settings". */
export function settingsModulesPhrase(moduleIds: readonly string[]): string {
  return joinPhrases(settingsModulesParts(moduleIds));
}
