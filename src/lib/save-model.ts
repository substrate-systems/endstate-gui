/**
 * What one answer of `capture` says: its apps, its settings, and what the engine could not read. This file
 * only reads. `save-choices.ts` says what is in the save, and `save-known.ts` says it in words.
 */

import type { CaptureConfigModule, CapturedApp, CaptureWarning, EndstateCaptureData, SavedAddition } from '@/types';
import { descriptionOf, lookOf } from './app-look';
import { isPart } from './app-part';
import { iconOf, iconSeen } from './known-apps';
import { pngOnly } from './png-icon';
import { appModuleKey, qualifiedModuleId, settingsKind, type SettingsKind } from './settings-kind';
import { causeSaid, engineSentence } from './engine-sentence';
import { inBrief, oneLine } from './setup-text';
import type { SourceInventoryCounts } from './source-inventory';
import { sourceName } from './source-names';
import { ownEntry } from './own-entry';

export type SaveAnswer = Pick<EndstateCaptureData, 'appsIncluded' | 'configModules' | 'configsCaptureErrors' | 'modulesWithoutApp' | 'sourceInventoryCounts' | 'warnings' | 'discovery' | 'additions'>;

/** `settings-only`: settings of an app, and the engine does not say of which. */
export type SaveRowKind = 'app' | 'settings-only' | Exclude<SettingsKind, 'app'>;

/** An app, or the settings of a module that the engine names no app for. */
export interface SaveRow {
  /** The same in each look. A choice of the person is for this key. */
  key: string;
  kind: SaveRowKind;
  name: string;
  /** What the letters of its tile come from, when that is not the name. */
  letters?: string;
  /** What `--exclude` takes for this row. */
  excludeId: string;
  /** Every exact name that the app has on this computer. */
  names: readonly string[];
  /** The settings modules that it names, and the preferences that are in the save with it. */
  modules: readonly string[];
  preferences: readonly Preference[];
  /** The package that is on this computer. Absent for an app that no package manager has, and for settings. */
  package?: string;
  /** No app of a person, see `app-part`. */
  part?: boolean;
  source?: string;
  /** Where this computer has the app from. */
  foundBy?: string;
  maker?: string;
  description?: string;
  fromPackage?: boolean;
  version?: string;
  icon?: string;
}

export interface Preference { module: string; id: string }

/** The files and registry values of one module, as an answer has them. */
export interface SettingsModule {
  id: string;
  name: string;
  /** `unknown`: the answer names the module, and says nothing of it. */
  held: 'yes' | 'no' | 'unknown';
  files: number;
  /** The engine has a line for its files, and found some. A module can have preferences alone. */
  hasFiles: boolean;
  /** Why not, or why not all. */
  why: readonly Reason[];
  /** Whether the person puts them back by hand. */
  byHand?: 'all' | 'part';
  remarks: readonly string[];
  /** What the engine says about files that a save only keeps, and a setup never uses. */
  kept: ReadonlyArray<{ message: string; saved: boolean }>;
}

export interface Look {
  rows: readonly SaveRow[];
  modules: ReadonlyMap<string, SettingsModule>;
  /** The modules with settings on this computer, also when these cannot be read. */
  here: ReadonlySet<string>;
  /** Modules whose preferences left the save with a left-out app. */
  leftAlong: ReadonlySet<string>;
  packages: SourceInventoryCounts;
  /** The extensions of editors and the command-line tools. Absent from an older engine. */
  additions?: readonly SavedAddition[];
  /** The warnings that are not about the settings of one module. */
  warnings: readonly CaptureWarning[];
  /** The engine's own words about settings that it failed to save. They are for the details alone. */
  problems: readonly string[];
  /** The places that were read, and the names of those that could not be. */
  read: ReadonlySet<string>;
  unread: readonly string[];
  /** Apps that the engine saw and does not know: they are not known to be in the file. */
  unplaced: readonly string[];
  /** Each name of an app that is here and not in the list, in small letters. */
  namesElsewhere: ReadonlySet<string>;
}

// ── Reasons ──────────────────────────────────────────────────────────────

export interface Reason {
  word: string;
  /** `missing`: something is there and is not in the save. `stays`: so too, and by a rule. `with`: another module saved it. */
  is: 'missing' | 'stays' | 'with' | 'none';
  /** It can work the next time, so a person has to know of it. */
  broke?: boolean;
  /** The entry of `REASONS` that this is, when the word is the sentence of the engine. */
  of?: Reason;
}

/** Settings that are on this computer, and that nobody could read. */
export const NOT_READABLE = 'They are there, but could not be read';

/**
 * The engine's reasons (cli-json-contract.md, "Why settings were not saved"), and the codes of the
 * discovery on Linux.
 */
export const REASONS: Record<string, Reason> = {
  account_bound: { word: 'They belong to your account', is: 'stays' },
  duplicate_settings: { word: 'Saved with another app', is: 'with' },
  no_restore: { word: 'Endstate could not put them back', is: 'stays' },
  not_found: { word: 'None found on this computer', is: 'none' },
  not_readable: { word: NOT_READABLE, is: 'missing', broke: true },
  required_file_missing: { word: 'A file that they need is missing', is: 'missing' },
  unsafe_location: { word: 'Endstate does not read them where they are, for example because they are a link', is: 'missing' },
  too_large: { word: 'One of their files is too large for Endstate', is: 'missing' },
  version_not_supported: { word: 'Endstate does not know this version of the app', is: 'missing' },
  not_supported: { word: "Endstate can't save this kind yet", is: 'missing' },
  two_copies: { word: 'Several copies of the app are here, and Endstate could not tell which one uses them', is: 'missing' },
  build_not_supported: { word: 'Endstate does not know this build of the app, or the way it starts', is: 'missing' },
  withheld: { word: 'Left out, because they can hold private data', is: 'stays' },
  failed: { word: 'Something went wrong with them', is: 'missing', broke: true },
  settings_not_saved: { word: 'Not all of them could be saved', is: 'missing', broke: true },
  settings_file_missing: { word: 'None found on this computer', is: 'none' },
  config_secret_scope_conflict: { word: 'A part is left out, because it can hold private data', is: 'missing' },
  // Preferences: single settings that Endstate reads out of a file.
  setting_unreadable: { word: 'A preference could not be read', is: 'missing', broke: true },
  setting_unavailable: { word: 'A preference is not there for this system', is: 'missing' },
  setting_owner_unavailable: { word: 'Endstate could not tell which copy of the app they belong to', is: 'missing', broke: true },
  app_identity_unavailable: { word: 'Not saved, because Endstate does not know where this app came from. Set them again on the new computer', is: 'missing' },
  app_version_unsupported: { word: 'This version of the app is too old for its preferences', is: 'missing' },
  app_migration_pending: { word: 'Open the app once, so that Endstate can read its preferences', is: 'missing', broke: true },
  settings_linux_variant_missing: { word: "Endstate can't save them on Linux yet", is: 'missing' },
  settings_content_unsupported: { word: "They hold something that Endstate can't save yet", is: 'missing' },
  settings_path_unreadable: { word: NOT_READABLE, is: 'missing', broke: true },
  settings_path_unsafe: { word: 'They are a link, not an ordinary file, or too large for Endstate', is: 'missing' },
};
/** A reason that this app has no words for. The engine has a sentence for one that is a warning of the save too. */
const newReason = (said: string | undefined): Reason => ({ word: ['Not saved', withoutStop(engineSentence(said))].join('. '), is: 'missing', broke: true });
const withoutStop = (text: string): string => text.replace(/\.$/, '');
/** The word for a code. The engine's sentence `said` stands where it names one of several causes, or where this app has no word. */
function reasonOf(code: string, said: string | undefined): Reason {
  const own = ownEntry(REASONS, code);
  const cause = causeSaid(code, said);
  return !own ? newReason(said) : cause === undefined ? own : { ...own, word: withoutStop(cause), of: own };
}

type AboutSettings = { code: string; moduleId?: string; itemId?: string };
/** The module of a warning that is about settings. It is said at these settings. */
const moduleOf = ({ code, moduleId, itemId }: AboutSettings): string | undefined =>
  (ownEntry(REASONS, code) || code.startsWith('settings_') ? moduleId ?? (itemId && qualifiedModuleId(itemId)) : undefined);

function readModule(id: string, module: CaptureConfigModule | undefined, name: string | undefined, warnings: ReadonlyArray<{ code: string; message?: string }>, said: ReadonlySet<string>): SettingsModule {
  const captured = module?.status === 'captured';
  // "error" says enough where an engine leaves out the reason.
  const reason = module?.reason || (module?.status === 'error' ? 'failed' : undefined);
  const reasons = [...new Set([...(reason ? [reason] : []), ...warnings.map(({ code }) => code)])]
    .map((code) => reasonOf(code, warnings.filter((warning) => warning.code === code).map(({ message }) => message).join(' ') || module?.errors?.join(' ')));
  // This one says only that there is a loss. Another reason says which.
  const why = reasons.filter((reason) => reason !== REASONS.settings_not_saved || !reasons.some((other) => other !== reason && other.is === 'missing'));
  const byHand = module?.byHand?.length ?? 0;
  return {
    id,
    name: oneLine(module?.displayName ?? name).replace(/ settings$/i, '') || appModuleKey(id),
    held: captured || why.some((reason) => reason.is === 'with') ? 'yes' : why.length > 0 ? 'no' : 'unknown',
    files: captured ? module.filesCaptured : 0,
    hasFiles: !!module && !reasons.some((reason) => reason.is === 'none'),
    why,
    byHand: !captured || byHand === 0 ? undefined : byHand >= (module.paths?.length ?? Infinity) ? 'all' : 'part',
    // A text that is a warning of the save too is said there.
    remarks: (module?.warnings ?? []).filter((text) => !said.has(oneLine(text))),
    kept: (module?.keptOnly ?? []).map(({ message, saved }) => ({ message, saved })),
  };
}

// ── Places that could not be read ────────────────────────────────────────

/** What the sources of the discovery look at. */
const LOOKED_AT: Record<string, string> = {
  'arch-explicit': 'pacman', 'debian-explicit': 'apt', 'rpm-explicit': 'dnf', 'zypper-explicit': 'zypper', 'flatpak-applications': 'Flatpak',
  apt: 'apt', dnf: 'dnf', pacman: 'pacman', zypper: 'zypper',
  'snap-applications': 'Snap', 'snap-applications-experimental': 'Snap', 'nix-user-profile': 'Nix', 'endstate-profile': 'the apps that Endstate installed',
  'xdg-desktop-applications': 'the menu of apps', 'catalog-executables': 'the folders with programs',
  'catalog-config-paths': 'the folders with settings', 'home-manager-live-settings': 'the folders with settings', uninstall_list: 'the list of installed programs',
  // The two ways to find a program on Linux that no package manager lists.
  other: 'the menu of apps and the folders with programs',
};
const OWN_SETTINGS = 'its own list of settings';

/** The warnings that say that a list or a catalogue could not be read, with its name. */
const UNREAD: Record<string, string> = {
  winget_source_unavailable: 'Winget', store_source_unavailable: 'Microsoft Store',
  inventory_union_skipped: 'the list of installed programs', host_check_unavailable: 'the list of installed packages', ordinary_discovery_failed: 'the lists of apps on this computer',
  module_catalog_unavailable: OWN_SETTINGS, settings_catalog_unavailable: OWN_SETTINGS, home_manager_registry_unavailable: OWN_SETTINGS,
  package_catalog_unavailable: 'its own list of apps', home_manager_provenance_unavailable: 'your Home Manager configuration',
  desktop_settings_not_read: 'the settings of your desktop', snap_command_evidence_unavailable: 'a part of Snap',
};

/** A source name a person can read. A new source's ID is not a label. */
export function captureSourceName(source: string): string | undefined {
  const name = sourceName(source);
  return ownEntry(LOOKED_AT, source) ?? (name !== source ? name : undefined);
}

/** The place that a warning says could not be read, or null for another warning. */
export function unreadBy(warning: Pick<CaptureWarning, 'code' | 'source' | 'driver'>): string | null {
  if (warning.code === 'source_failed' || warning.code === 'capture_source_unavailable') {
    return captureSourceName(warning.source ?? '') ?? captureSourceName(warning.driver ?? '') ?? 'one of the places with apps';
  }
  return ownEntry(UNREAD, warning.code) ?? null;
}

/** What was not read here are settings or notes about them, and no app. */
// nosemgrep: ep-word-set-hint-js -- codes that the engine names, not free text
const NOT_ABOUT_APPS = new Set(['module_catalog_unavailable', 'settings_catalog_unavailable', 'home_manager_registry_unavailable', 'home_manager_provenance_unavailable', 'desktop_settings_not_read']);

/** Every place with apps has answered, so an app that the look did not find is not here. */
export const foundAllApps = ({ discovery, warnings }: SaveAnswer): boolean => !discovery?.sources?.some(({ state }) => state === 'failed')
  && ![...(warnings ?? []), ...(discovery?.warnings ?? [])].some((warning) => unreadBy(warning) !== null && !NOT_ABOUT_APPS.has(warning.code));

// ── The answer ───────────────────────────────────────────────────────────

/** One package manager has two sources, so a package keeps its name when it changes between them. */
export const exact = (name: string) => name.replace(/^msstore:/, 'winget:');
/** An `excludeId` without its source. The engine writes "%" and "," in it as `%25` and `%2C`. */
export const packageOf = (id: string) => id.slice(id.indexOf(':') + 1).replace(/%2C/g, ',').replace(/%25/g, '%');
/** The managers whose names an app has. A name that no manager gives is of a program that Endstate knows. */
const managersOf = (names: readonly string[]) => [...new Set(names.flatMap((name) => name.match(/^([^:]+):/)?.[1] ?? []))].filter((source) => source !== 'other' && source !== 'uninstall_list');
const listed = (byModule: Record<string, string[]> | undefined): Preference[] => Object.entries(byModule ?? {}).flatMap(([module, ids]) => ids.map((id) => ({ module, id })));

/** A warning names its app by the source and the reference, which are the exact name of the app in the looks. */
export const isAbout = ({ source, ref }: CaptureWarning, { excludeId, names }: Pick<SaveRow, 'excludeId' | 'names'>): boolean => {
  if (!source || !ref) return false;
  const name = exact(`${source}:${ref.trim().replace(/%/g, '%25').replace(/,/g, '%2C')}`);
  return exact(excludeId) === name || names.includes(name);
};

function readApp(app: CapturedApp): SaveRow {
  const excludeId = app.excludeId!;
  const names = app.names ?? [];
  const [source] = managersOf([excludeId]);
  return {
    key: `app:${exact(excludeId)}`, kind: 'app', name: oneLine(app.name) || oneLine(app.id), excludeId, names: names.map(exact),
    modules: app.moduleIds ?? [],
    preferences: [...listed(app.settingIdsByModule), ...listed(app.keepsSettingIds)],
    package: source && oneLine(packageOf(excludeId)), source,
    foundBy: [...new Set(managersOf([excludeId, ...names]).map(sourceName))].join(' and ') || 'Its program, not a package manager',
    ...descriptionOf(lookOf(app)), maker: oneLine(app.maker) || undefined, version: oneLine(app.version) || undefined, icon: pngOnly(app.icon),
    part: isPart((app as { kind?: unknown }).kind, app.name, packageOf(excludeId)) || undefined,
  };
}

/** What Save needs from every answer, and what this one lacks of it. */
export function lacksOf(answer: SaveAnswer): string | null {
  if (!answer.appsIncluded) return 'appsIncluded';
  if (!answer.modulesWithoutApp) return 'modulesWithoutApp';
  return (['excludeId', 'names', 'moduleIds'] as const).find((field) => answer.appsIncluded!.some((app) => !app[field])) ?? null;
}

export function readAnswer(answer: SaveAnswer): Look {
  const warnings: Array<CaptureWarning & AboutSettings> = [...(answer.warnings ?? []), ...(answer.discovery?.warnings ?? []).map((warning) => ({ ...warning, message: warning.message ?? '' }))];
  const apps = new Map<string, SaveRow>();
  for (const row of (answer.appsIncluded ?? []).map(readApp)) {
    const same = apps.get(row.key);
    apps.set(row.key, same ? { ...same, modules: [...new Set([...same.modules, ...row.modules])], preferences: [...same.preferences, ...row.preferences] } : row);
  }

  const alone = new Map((answer.modulesWithoutApp ?? []).map((module) => [module.id, module]));
  const ids = new Set([...(answer.configModules ?? []).map((module) => module.id), ...alone.keys(), ...[...apps.values()].flatMap((row) => row.modules), ...warnings.flatMap((warning) => moduleOf(warning) ?? [])]);
  const said = new Set(warnings.map((warning) => oneLine(warning.message)));
  const modules = new Map([...ids].map((id) => [id, readModule(id, answer.configModules?.find((module) => module.id === id), alone.get(id)?.displayName, warnings.filter((warning) => moduleOf(warning) === id), said)]));

  const named = new Set([...apps.values()].flatMap((row) => row.modules));
  const settings = [...modules.values()].filter(({ id }) => !named.has(id)).flatMap(({ id, name, held, why }): SaveRow[] => {
    const preferences = (alone.get(id)?.settingIds ?? []).map((preference) => ({ module: id, id: preference }));
    const kind = settingsKind(id);
    // Nothing is there, or nothing is known. Of an app that is not on this computer, a file that they need is missing.
    const isThere = held === 'yes' || preferences.length > 0 || why.some((reason) => reason.is !== 'none' && !(kind === 'app' && reason === REASONS.required_file_missing));
    return isThere ? [{ key: `settings:${id}`, kind: kind === 'app' ? 'settings-only' : kind, name: kind === 'app' ? `Settings of ${name}` : name, letters: name, excludeId: id, names: [], modules: [id], preferences,
      // The icon of the program that they are for. It says what they are, and not that an app on this list owns them.
      icon: kind === 'app' ? lookOf(alone.get(id) ?? {}).icon ?? iconOf({ name }) ?? iconSeen(name) : undefined }] : [];
  });

  const rows = [...inBrief([...apps.values()]), ...settings];
  const withPreferences = new Set(rows.flatMap((row) => row.preferences.map((preference) => preference.module)));
  const here = new Set(rows.flatMap((row) => row.modules).filter((id) => {
    const { held, why } = modules.get(id)!;
    return held !== 'no' || withPreferences.has(id) || why.some((reason) => reason.is !== 'none');
  }));

  const others = warnings.filter((warning) => !moduleOf(warning));
  const unresolved = answer.discovery?.unresolved ?? [];
  const sources = answer.discovery?.sources ?? [];
  const failed = sources.filter((source) => source.state === 'failed').map((source) => unreadBy({ code: 'source_failed', source: source.id }));
  return {
    rows, modules, here,
    leftAlong: new Set(others.filter((warning) => warning.code === 'excluded_preferences_left_out').map((warning) => warning.moduleId ?? '')),
    packages: Object.fromEntries(Object.entries(answer.sourceInventoryCounts ?? {}).filter(([, count]) => count > 0)),
    additions: answer.additions,
    warnings: others,
    problems: [...new Set((answer.configsCaptureErrors ?? []).map(oneLine).filter(Boolean))],
    read: new Set(sources.filter((source) => source.state === 'succeeded').map((source) => source.id)),
    // The warning says the same as the state. An answer that has only one of them is as clear.
    unread: [...new Set([...failed, ...others.map(unreadBy)].filter((name): name is string => name !== null))],
    unplaced: [...new Set(unresolved.filter((item) => item.package === undefined).map((item) => oneLine(item.displayName) || oneLine(item.id)))],
    namesElsewhere: new Set(unresolved.flatMap((item) => [item.displayName, item.id, item.package, ...(item.evidence ?? []).map((fact) => fact.ref)]).flatMap((name) => name?.toLowerCase() || [])),
  };
}

// ── Names ────────────────────────────────────────────────────────────────

/** What to call each of these rows, so that no two have the same words: the name, else also its source, else its package. */
export function labelsOf(rows: readonly SaveRow[]): ReadonlyMap<string, string> {
  const options = (row: SaveRow) => [row.name, ...(row.source ? [`${row.name} from ${sourceName(row.source)}`] : []), `${row.name} (${row.package ?? row.excludeId.replace(/^uninstall_list:/, '')})`];
  const count = new Map<string, number>();
  for (const text of rows.flatMap((row) => [...new Set(options(row).map((option) => option.toLowerCase()))])) count.set(text, (count.get(text) ?? 0) + 1);
  return new Map(rows.map((row) => [row.key, options(row).find((text) => count.get(text.toLowerCase()) === 1) ?? row.excludeId]));
}
