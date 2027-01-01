/**
 * A stand-in for `capture --exclude` on invented computers. It decides by itself what a save holds, from the
 * computer and the rules in the engine's contract, and it shares no code with the Save screen. The answers of
 * the real engine in `engine-answers/capture.json` keep it honest: for the same request it says the same.
 */

import type { CaptureConfigModule, CapturedApp, CaptureWarning, EndstateCaptureData, SavedAddition } from '@/types';

/** `preferences`: the files are gone, and the preferences are still there. `unread`: the files are gone, and the preferences cannot be read. */
export type Settings = 'there' | 'none' | 'unreadable' | 'preferences' | 'unread';
export type Lister = 'winget' | 'chocolatey' | 'flatpak' | 'apt';
/** A package with the name that people see, and on Windows the keys of its entries in the list of installed programs. */
export type Listed = readonly [ref: string, name: string, ...entries: string[]];

export interface Computer {
  system: 'windows' | 'linux';
  winget?: readonly Listed[];
  msstore?: readonly Listed[];
  choco?: readonly Listed[];
  /** The list of installed programs. */
  list?: readonly Listed[];
  flatpak?: readonly Listed[];
  apt?: readonly string[];
  /** Names in the menu that no package has. */
  menu?: readonly string[];
  /** The lists that cannot be read. */
  fails?: readonly Lister[];
  settings: Readonly<Record<string, Settings>>;
  /** The programs with an address with a login in their settings. */
  logins?: readonly string[];
  /** The extensions and tools. One with an `app` leaves the save with the app that has these settings. */
  additions?: readonly SavedAddition[];
}

export type Answer = Pick<EndstateCaptureData, 'configModules' | 'sourceInventoryCounts' | 'warnings' | 'discovery' | 'additions'> & Required<Pick<EndstateCaptureData, 'appsIncluded' | 'modulesWithoutApp'>>;

interface Program {
  title: string;
  /** The packages that have these settings, by their manager. */
  has: Partial<Record<'winget' | 'chocolatey' | 'flatpak' | 'apt', readonly string[]>>;
  /** The start of its names in the list of installed programs. */
  listed?: string;
  files: number;
  preferences: readonly string[];
  /** Packages that Endstate knows by their name alone, so they keep no preference. */
  byName?: readonly string[];
  /** The Flatpak and the distribution package are one app. */
  isOne?: boolean;
}

export const PROGRAMS: Readonly<Record<string, Program>> = {
  'example-editor': { title: 'Example Editor', has: { winget: ['Example.Editor'], chocolatey: ['example-editor'], flatpak: ['org.example.Editor'], apt: ['example-editor'] }, byName: ['example-editor'], files: 1, preferences: ['tabs', 'wrap'] },
  'example-suite': { title: 'Example Suite', has: { winget: ['Example.Suite', 'Example.Calendar'], flatpak: ['org.example.Suite'] }, files: 2, preferences: ['tabs'] },
  'example-notes': { title: 'Example Notes', has: { winget: ['Example.Notes'], chocolatey: ['example-notes'], flatpak: ['org.example.Notes'] }, listed: 'Example Notes', files: 1, preferences: [] },
  'example-paint': { title: 'Example Paint', has: { winget: ['Example.Paint'], chocolatey: ['example-paint'], flatpak: ['org.example.Paint'], apt: ['example-paint'] }, files: 0, preferences: ['help'] },
  'example-tool': { title: 'Example Tool', has: { winget: ['Example.Tool'], flatpak: ['org.example.Tool'], apt: ['example-tool'] }, files: 1, preferences: [] },
  'example-studio': { title: 'Example Studio', has: { flatpak: ['com.example.studio'], apt: ['example-studio'] }, files: 1, preferences: ['theme'], isOne: true },
  'example-browser': { title: 'Example Browser', has: { winget: ['Example.Browser'], chocolatey: ['example-browser'] }, byName: ['example-browser'], files: 0, preferences: ['home'] },
  // An app can have the settings of more than one module.
  'example-templates': { title: 'Example Templates', has: { winget: ['Example.Suite'], flatpak: ['org.example.Suite'] }, files: 1, preferences: [] },
};

/** An app of the answer, or a distribution package that only has a place in a count. */
interface Thing {
  id: string;
  name: string;
  source: string;
  names: string[];
  uses: string[];
  /** The programs of which it keeps the preferences when another app leaves. */
  keeps: string[];
  counted?: boolean;
}

const programsOf = (manager: keyof Program['has'], ref: string) => Object.keys(PROGRAMS).filter((id) => PROGRAMS[id].has[manager]?.includes(ref));
const keepersOf = (uses: string[], ref: string) => uses.filter((id) => !PROGRAMS[id].byName?.includes(ref));

function onWindows({ winget = [], msstore = [], choco = [], list = [], fails = [] }: Computer): Thing[] {
  const packages = [
    ...(fails.includes('winget') ? [] : [...winget.map((row) => ['winget', row] as const), ...msstore.map((row) => ['msstore', row] as const)]),
    ...(fails.includes('chocolatey') ? [] : choco.map((row) => ['chocolatey', row] as const)),
  ];
  packages.sort(([from, a], [to, b]) => Number(from === 'chocolatey') - Number(to === 'chocolatey') || (a[0].toLowerCase() < b[0].toLowerCase() ? -1 : 1));
  const things = packages.map(([source, [ref, name]]): Thing => {
    const uses = programsOf(source === 'chocolatey' ? 'chocolatey' : 'winget', ref);
    return { id: `${source}:${ref}`, name, source, names: [`${source}:${ref}`], uses, keeps: keepersOf(uses, ref) };
  });
  const own: Thing[] = [];
  for (const [key, name] of list) {
    // Winget says which entry is its own. For a Chocolatey package only the names can agree.
    const its = things.filter((thing, index) => packages[index][1].slice(2).includes(key) || (thing.source === 'chocolatey' && thing.name === name));
    if (its.length === 1) its[0].names.push(`uninstall_list:${key}`);
    if (its.length > 0) continue;
    const uses = Object.keys(PROGRAMS).filter((id) => PROGRAMS[id].listed && name.startsWith(PROGRAMS[id].listed!));
    own.push({ id: `uninstall_list:${key}`, name, source: 'winget', names: [`uninstall_list:${key}`], uses, keeps: uses });
  }
  return [...things, ...own];
}

function onLinux({ flatpak = [], apt = [], fails = [] }: Computer): Thing[] {
  const packages = [...(fails.includes('flatpak') ? [] : flatpak.map(([ref, name]) => ['flatpak', ref, name] as const)), ...(fails.includes('apt') ? [] : apt.map((ref) => ['apt', ref, ref] as const))];
  const things: Thing[] = [];
  for (const [manager, ref, name] of packages) {
    const uses = programsOf(manager, ref);
    const one = uses.find((id) => PROGRAMS[id].isOne);
    const before = one && things.find((thing) => thing.names.includes(`other:${one}`));
    if (before) before.names.push(`${manager}:${ref}`);
    else things.push({ id: `${manager}:${ref}`, name: one ?? name, source: one ? 'flatpak' : manager, names: [`${manager}:${ref}`, ...(one ? [`other:${one}`] : [])], uses, keeps: uses, counted: manager === 'apt' && !one });
  }
  return things;
}

export class Refusal extends Error {
  constructor(readonly code: 'MANIFEST_VALIDATION_ERROR' | 'CAPTURE_FAILED') { super(code); }
}

const NOT_FOUND = { status: 'skipped', reason: 'not_found', filesCaptured: 0 } as const;
const PLACES = { flatpak: 'flatpak-applications', apt: 'debian-explicit' } as const;
const withModules = (ids: string[], what: (id: string) => readonly string[]) => (ids.length > 0 ? Object.fromEntries(ids.map((id) => [`apps.${id}`, [...what(id)]])) : undefined);

/** What the engine answers, and so what it writes: an app, a file or a preference is in the save when it is in the answer. */
export function standIn(computer: Computer, exclude: readonly string[] = []): Answer {
  const { system, fails = [], logins = [], settings, menu = [], winget = [], msstore = [] } = computer;
  // On Windows, an empty list of Winget means that it could not be read.
  if (system === 'windows' && (fails.includes('winget') || winget.length + msstore.length === 0)) throw new Refusal('CAPTURE_FAILED');
  const all = system === 'windows' ? onWindows(computer) : onLinux(computer);
  const programs = Object.keys(PROGRAMS);
  if (exclude.some((id) => !programs.includes(id.replace(/^apps\./, '')) && !all.some((thing) => !thing.counted && thing.id === id))) throw new Refusal('MANIFEST_VALIDATION_ERROR');

  const stays = all.filter((thing) => !exclude.includes(thing.id));
  const users = (id: string, of: Thing[]) => of.filter((thing) => thing.uses.includes(id));
  const isIn = (id: string) => !exclude.includes(`apps.${id}`) && (users(id, all).length === 0 || users(id, stays).length > 0);
  const saved = programs.filter(isIn);

  if (stays.length === 0 && !saved.some((id) => settings[id] === 'there' && PROGRAMS[id].files > 0)) throw new Refusal('CAPTURE_FAILED');

  const hasPreferences = (now: Settings) => now === 'there' || now === 'preferences';
  // The first app that keeps the preferences has them. When it leaves, the next one takes them.
  const owners = new Map(saved.flatMap((id): Array<[string, Thing | undefined]> => {
    const those = all.filter((thing) => thing.keeps.includes(id));
    const isRead = PROGRAMS[id].preferences.length > 0 && hasPreferences(settings[id]) && those.some((thing) => !thing.counted);
    return isRead ? [[id, those.filter((thing) => stays.includes(thing)).sort((a, b) => Number(!!a.counted) - Number(!!b.counted))[0]]] : [];
  }));
  /** The engine reads preferences only for an app that keeps them, and not for a distribution package alone. */
  const readsPreferences = (id: string) => all.some((thing) => thing.keeps.includes(id) && !thing.counted);
  /** Also when the app that keeps the preferences leaves. */
  const hasUnread = (id: string) => (settings[id] === 'unreadable' || settings[id] === 'unread') && readsPreferences(id);
  const isNamed = (id: string) => PROGRAMS[id].files > 0 || owners.has(id) || hasUnread(id);

  const warnings: CaptureWarning[] = [];
  const warn = (code: string, message: string, more: Partial<CaptureWarning> = {}) => warnings.push({ code, message, ...more });
  for (const lister of fails) {
    warn('capture_source_unavailable', `The source ${lister} could not be read, so what it knows is missing from the save.`, { driver: lister, ...(lister === 'flatpak' || lister === 'apt' ? { source: PLACES[lister] } : {}) });
  }
  if (system === 'windows' && (computer.choco ?? []).length === 0 && !fails.includes('chocolatey')) warn('capture_source_unavailable', 'The source chocolatey could not be read (empty_list), so its apps are missing from the save.', { driver: 'chocolatey' });
  if (system === 'windows' && (computer.list ?? []).length === 0) warn('capture_source_unavailable', 'The source uninstall_list could not be read (unreadable), so its apps are missing from the save.', { driver: 'uninstall_list' });
  for (const id of saved) {
    const { title, preferences, files } = PROGRAMS[id];
    if (preferences.length > 0 && hasUnread(id)) warn('setting_unreadable', `Could not read ${preferences.join(', ')} of ${title}.`, { moduleId: `apps.${id}` });
    if (settings[id] === 'unreadable' && files > 0) warn('settings_not_saved', `Not all settings of ${title} could be saved.`, { moduleId: `apps.${id}` });
    if (((settings[id] === 'there' && files > 0) || owners.get(id)) && users(id, all).length > users(id, stays).length) warn('excluded_settings_kept', `The save keeps the settings of ${title}, because this stays and uses them too: ${users(id, stays)[0].name}. To leave these settings out too, name --exclude apps.${id}.`, { moduleId: `apps.${id}` });
    if (owners.has(id) && !owners.get(id)) warn('excluded_preferences_left_out', `The preferences of ${title} left the save, because Endstate cannot put them back without the app.`, { moduleId: `apps.${id}` });
  }
  for (const thing of stays) {
    if (thing.source === 'chocolatey' && stays.some((other) => other.source !== 'chocolatey' && other.name === thing.name)) warn('possible_duplicate', `${thing.name} was found twice: once through winget and once through chocolatey.`, { driver: 'chocolatey', source: 'chocolatey', ref: thing.id.slice(11) });
  }

  const apps = stays.filter((thing) => !thing.counted);
  const counted = stays.filter((thing) => thing.counted).length;
  const ownPreferences = (thing: Thing | undefined) => [...owners].filter(([, owner]) => owner === thing && owner !== undefined).map(([id]) => id);
  return {
    appsIncluded: apps.map((thing): CapturedApp => {
      const others = [...owners].filter(([id, owner]) => owner && owner !== thing && thing.keeps.includes(id)).map(([id]) => id);
      return {
        id: thing.id.slice(thing.id.indexOf(':') + 1), name: thing.name, source: thing.source as CapturedApp['source'], excludeId: thing.id, names: thing.names,
        moduleIds: thing.uses.filter((id) => isIn(id) && isNamed(id)).map((id) => `apps.${id}`),
        settingIdsByModule: withModules(ownPreferences(thing), (id) => PROGRAMS[id].preferences),
        keepsSettingIds: withModules(others, (id) => PROGRAMS[id].preferences),
      };
    }),
    modulesWithoutApp: saved.filter((id) => !apps.some((thing) => thing.uses.includes(id)) && isNamed(id) && (PROGRAMS[id].files > 0 || readsPreferences(id))).map((id) => ({
      id: `apps.${id}`, displayName: PROGRAMS[id].title, ...(owners.get(id) && { settingIds: [...PROGRAMS[id].preferences] }),
    })),
    configModules: saved.filter((id) => PROGRAMS[id].files > 0).map((id): CaptureConfigModule => ({
      id: `apps.${id}`, appId: id, displayName: PROGRAMS[id].title, wingetRefs: [],
      ...({ there: { status: 'captured', filesCaptured: PROGRAMS[id].files }, none: NOT_FOUND, preferences: NOT_FOUND, unread: NOT_FOUND, unreadable: { status: 'error', reason: 'not_readable', filesCaptured: 0 } } as const)[settings[id] ?? 'none'],
      ...(logins.includes(id) && { warnings: [`The saved settings of ${PROGRAMS[id].title} have an address with a login in one file, at ${id}/feeds.ini. Keep the save private, or take the login out there and save again.`] }),
    })),
    ...(computer.additions && { additions: computer.additions.filter(({ app }) => !app || apps.some((thing) => thing.uses.some((id) => `apps.${id}` === app))) }),
    ...(counted > 0 && { sourceInventoryCounts: { apt: counted } }),
    ...(warnings.length > 0 && { warnings }),
    ...(system === 'linux' && { discovery: {
      sources: (['flatpak', 'apt'] as const).map((lister) => ({ id: PLACES[lister], state: fails.includes(lister) ? 'failed' as const : 'succeeded' as const })),
      unresolved: [
        ...all.filter((thing) => !thing.names.some((name) => name.startsWith('other:'))).map((thing) => ({ id: thing.id.replace(/^apt:/, 'debian:'), displayName: thing.id.slice(thing.id.indexOf(':') + 1), package: thing.id, inSave: stays.includes(thing) })),
        ...menu.map((name, index) => ({ id: `desktop:thing${index}.desktop`, displayName: name })),
      ],
      warnings: fails.filter((lister): lister is keyof typeof PLACES => lister in PLACES).map((lister) => ({ code: 'source_failed', source: PLACES[lister] })),
    } }),
  };
}

/** What the Save screen reads of an answer, in one order and without the engine's words, so that two answers can be compared. */
export function gistOf({ appsIncluded, modulesWithoutApp, configModules = [], sourceInventoryCounts, warnings = [], discovery }: Answer) {
  const sorted = (texts: readonly string[] = []) => [...texts].sort();
  const lines = (byModule: Record<string, string[]> | undefined) => sorted(Object.entries(byModule ?? {}).map(([id, ids]) => `${id}: ${sorted(ids).join(' ')}`));
  return {
    apps: appsIncluded.map((app) => ({ name: app.name, source: app.source, excludeId: app.excludeId, names: sorted(app.names), modules: sorted(app.moduleIds), has: lines(app.settingIdsByModule), keeps: lines(app.keepsSettingIds) })).sort((a, b) => (a.excludeId! < b.excludeId! ? -1 : 1)),
    alone: modulesWithoutApp.map(({ id, displayName, settingIds }) => `${id} "${displayName}" ${sorted(settingIds).join(' ')}`).sort(),
    modules: configModules.map(({ id, displayName, status, reason, filesCaptured }) => `${id} "${displayName}" ${status} ${reason ?? ''} ${filesCaptured}`).sort(),
    packages: sourceInventoryCounts ?? {},
    // The engine says for some computers a second time that it could not ask the distribution.
    warnings: warnings.filter(({ code }) => code !== 'host_check_unavailable').map(({ code, driver, source, moduleId, ref }) => [code, driver, source, moduleId, ref].filter(Boolean).join(' ')).sort(),
    places: discovery?.sources?.map(({ id, state }) => `${id} ${state}`).filter((text) => Object.values(PLACES).some((place) => text.startsWith(place))).sort(),
    unresolved: discovery?.unresolved?.map((item) => `${item.id} ${item.displayName} ${item.package ?? ''}`).sort(),
  };
}
