/**
 * An engine for the tests of a setup. It answers `plan`, `apply` and `verify` for one invented setup as
 * cli-json-contract.md says, above all for `--only`, `--restore-filter`, `--show-left-out` and `--expect-manifest-hash`.
 */
import type { AdditionRow, ApplyAction, CommandWarning, ConfigResolution, EndstateApplyData, EndstateCapabilitiesData, PortableSettingResult, RestoreEntryRow, StayingItem } from '../types';

/** The word for what a setup does itself. */
export const OWN_WORD = '_manifest';

/** An app with a settings folder for each version. */
export interface FakeVersions {
  /** Its saved set is there from each of these versions. "5.1#2" is a second copy of 5.1. */
  saved: string[];
  /** These versions have a folder here. Without any the app has to be started once. */
  here: string[];
  /** The installed version, when the engine knows it. "6.0.3" has the folder "6.0". */
  installed?: string;
  /** The folders that take settings of another version. Without this each does. */
  takes?: string[];
}

export interface FakeModule {
  id: string;
  /** The name in the catalogue. The engine gives it on each row of what the setup writes, and in its list of modules with plain files. */
  name?: string;
  versions?: FakeVersions;
  /** The ids of the rows whose settings these are. None: the settings belong to no app. */
  owners?: string[];
  /** What it writes. Without rows it has one saved set. */
  entries?: RestoreEntryRow[];
  /** Why the engine does not bring it back. */
  fails?: string;
  /** Its preferences, instead of a saved set. */
  settings?: Array<Pick<PortableSettingResult, 'id'>>;
  /** Another module that writes the same place, so that neither comes in a run with both. */
  collides?: string;
  /** Home Manager places its files, so a run with it activates that configuration. */
  home?: boolean;
  /** A folder shows its app too, so its saved set is in the run also when the lists leave the app out. */
  folder?: boolean;
  /** Only a package manager knows its version, and the engine asks that one for chosen settings alone. */
  asks?: boolean;
  /** Its app is open, so the engine writes none of its settings. */
  open?: boolean;
  /** Its app was never started: the engine writes none of its plain files, or neither those nor its preferences. */
  start?: 'files' | 'all';
  /** What a run makes of its saved set or of its preferences, when they do not just come. Plain files end one by one: see `FakeSetup.files`. */
  end?: { status: string; reason?: string; message?: string };
}

/** How a run ends for one plain file. `not_in_save`: the save does not have it, and the setup needs it. `held`: a file of the setup itself, whose place the settings of an app take. */
export type FileEnd = 'restored' | 'skipped_up_to_date' | 'skipped_missing_source' | 'failed' | 'not_in_save' | 'held';

/** How a run ends for one app. `gone`: the answer says nothing of it. */
export interface FakeEnd extends Partial<ApplyAction> { gone?: boolean }

export interface FakeSetup {
  /** The rows of `apply --dry-run` for the whole setup, in the order of the file. */
  apps: ApplyAction[];
  modules?: FakeModule[];
  /** What the setup writes itself: every row that names no module, or names one that the catalogue does not confirm. */
  own?: RestoreEntryRow[];
  /** The modules that only the setup names, whose app was never started. The engine writes none of their files. */
  ownStart?: string[];
  networkPaths?: string[];
  /** What the save holds and this computer has no use for. */
  staying?: StayingItem[];
  /** The places that have a file with other content already. */
  here?: string[];
  /** The names that the catalogue has beside those of `modules`. */
  names?: Record<string, string>;
  /** The engine says in a look what `plan` says, as one with `features.previewNetworkPaths`. */
  saysAll?: boolean;
  warnings?: CommandWarning[];
  /** Stands for the bytes of the file, when the answer also depends on something else, such as the choices of the person. */
  file?: string;
  /** The package manager that some apps need (`backend_unavailable`) must be set up once: a run can do it, a run tries and fails, or the person does it in a terminal. */
  oneTime?: 'works' | 'fails' | 'terminal';
  /** Home Manager gets secrets from this setup, and nothing that would place them. */
  onlySecrets?: boolean;
  /** Another program has the package manager, so a look and a run fail at each app that is not known to be here. It is what the engine says. */
  locked?: string;
  /** How a run ends for the apps that it does not just install, by id. */
  ends?: Record<string, FakeEnd>;
  /** The apps whose place on a network has them, when the run looks there. */
  onNetwork?: string[];
  /** How a run ends for the plain files that it does not just write, by their place. */
  files?: Record<string, FileEnd>;
  /** The extensions and tools of the save, as a look has them. */
  additions?: AdditionRow[];
  /** How a run ends for those that it does not just install, by `kind:name`. */
  additionEnds?: Record<string, Partial<AdditionRow>>;
}

export interface Answer {
  data?: Record<string, unknown>;
  events: Array<Record<string, unknown>>;
  error: { code: string; message: string } | null;
}

/** The engine's one word for the plain files of an app. It has a reason only when every file was there already. */
export function endOfFiles(ends: readonly FileEnd[], dryRun: boolean): { status: string; reason?: string } {
  const isWritten = ends.includes('restored');
  if (ends.includes('failed') || ends.includes('not_in_save')) return { status: isWritten && !dryRun ? 'rollback_failed' : 'failed' };
  if (isWritten) return { status: dryRun ? 'planned' : 'restored' };
  return ends.every((end) => end === 'skipped_up_to_date') ? { status: 'skipped', reason: 'already_up_to_date' } : { status: 'skipped' };
}

const FILE_SAYS: Record<FileEnd, { status: string; reason: string | null; message: string }> = {
  restored: { status: 'restored', reason: null, message: 'Settings restored' },
  skipped_up_to_date: { status: 'skipped_up_to_date', reason: 'already_up_to_date', message: 'Already up to date' },
  skipped_missing_source: { status: 'skipped_missing_source', reason: 'source_missing', message: 'Not included in the saved setup' },
  failed: { status: 'failed', reason: 'restore_failed', message: 'open /home/user/.config/x: permission denied' },
  not_in_save: { status: 'failed', reason: 'restore_failed', message: 'The saved setup does not include this required file.' },
  held: { status: 'failed', reason: 'target_collision', message: 'target_collision' },
};

/** What this engine says of itself. `lacks`: the flags that it does not have. */
export function capabilitiesOf(
  { lacks = [], os, features = { restoreFilter: { manifestEntries: OWN_WORD }, captureNames: true } }: { lacks?: string[]; os?: string; features?: Record<string, unknown> } = {},
): EndstateCapabilitiesData {
  const has = (...flags: string[]) => ({ supported: true, flags: flags.filter((flag) => !lacks.includes(flag)) });
  return {
    commands: {
      capture: has('--exclude'),
      plan: has('--choices', '--only', '--restore-filter', '--show-left-out'),
      apply: has('--expect-manifest-hash', '--dry-run', '--show-left-out', '--enable-restore', '--restore-filter', '--restore-target', '--only', '--choices'),
      verify: has('--choices', '--only', '--no-restore', '--restore-filter'),
    },
    features, ...(os ? { platform: { os, drivers: [] } } : {}),
  } as unknown as EndstateCapabilitiesData;
}

/** The engine's hash of the file: another setup has another one. */
export function hashOf(setup: FakeSetup): string {
  let hash = 0xcbf29ce4;
  for (const character of setup.file ?? JSON.stringify(setup)) hash = Math.imul(hash ^ character.codePointAt(0)!, 0x01000193) >>> 0;
  return hash.toString(16).padStart(16, '0');
}

const waitsForSetup = ({ reason }: ApplyAction): boolean => reason === 'backend_unavailable';

const canName = (id: string): boolean => id !== '' && id.trim() === id && !id.includes(',');

const wordOf = (args: readonly string[], flag: string): string | undefined => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
/** The value of a flag that is a list. Absent when the command does not have the flag. */
export const listOf = (args: readonly string[] = [], flag: string): string[] | undefined => wordOf(args, flag)?.split(',').filter(Boolean);

const failure = (message: string, code = 'MANIFEST_VALIDATION_ERROR'): Answer => ({ events: [], error: { code, message } });

interface Lists {
  only?: string[];
  filter?: string[];
  restores: boolean;
  /** The rows say whether the command acts on them, and not only what the lists name. */
  showsAll?: boolean;
  /** This run does the one-time setup of a package manager first. */
  setsUp?: boolean;
  /** By the ID of a saved set: the folder that the person chose for it. */
  targets?: ReadonlyMap<string, string>;
}

/** A row, and whether a command with these lists acts on it. */
type Said<T> = { row: T; acts: boolean };

const captureOf = (moduleId: string): string => `capture-${moduleId}`;
/** `isOld`: files that carry no version, which are no saved set. The engine has a row for them all the same. */
const setOf = (moduleId: string, isOld: boolean, acts: boolean, rest: Partial<Record<keyof ConfigResolution, unknown>>): Said<ConfigResolution> => ({
  acts,
  row: {
    captureId: captureOf(moduleId), moduleId, configSetId: isOld ? 'legacy' : 'default', resolution: isOld ? 'legacy_unverified' : 'direct', targetCandidates: [], migrationPath: [], resolvedTargets: [],
    reason: null, label: isOld ? 'Compatibility unknown' : 'Compatible', message: '', remediation: null, ...rest,
  } as unknown as ConfigResolution,
});

/** What the engine says of plain files that the first start of their app would replace. */
const STARTS = {
  status: 'skipped', reason: 'first_start_needed', label: 'Not restored', message: 'The first start of the app would replace some of these settings.',
  remediation: 'Start the application once and close it. Then restore its settings alone: endstate restore --enable-restore',
};

export const versionOf = (moduleId: string, version: string): string => `${captureOf(moduleId)}-${version}`;
export const folderOf = (moduleId: string, version: string): string => `folder-${moduleId}-${version}`;
const newestFirst = (a: string, b: string): number => b.localeCompare(a, 'en', { numeric: true });
const numberOf = (saved: string): string => saved.split('#')[0];
type VersionRow = Partial<Record<keyof ConfigResolution, unknown>>;
/**
 * Gives out the folders as the engine does: what the person chose, then the same version, then the newest saved one for
 * the folder of the installed version, or for the newest folder when nobody knows that version and no other one fits. The facts are in fields
 * ("Versions and Folders of a Row" of cli-json-contract.md), and the sentences say them again for a terminal.
 */
function versionRows({ id, versions }: FakeModule, targets: ReadonlyMap<string, string> = new Map()): VersionRow[] {
  const { here, installed, takes } = versions!;
  const saved = [...versions!.saved].sort(newestFirst);
  const fits = (version: string, folder: string) => numberOf(version) === folder || !takes || takes.includes(folder);
  const home = here.find((folder) => installed === folder || installed?.startsWith(`${folder}.`));
  const lacksFolder = installed !== undefined && !home;
  /** The only folder of another version that settings go into without a choice. */
  const first = home ?? [...here].sort(newestFirst)[0];
  const chosen = (version: string) => targets.get(versionOf(id, version));
  const goes = new Map<string, string>();
  for (const version of saved) { const folder = here.find((one) => folderOf(id, one) === chosen(version)); if (folder) goes.set(folder, version); }
  const twins = new Set<string>();
  for (const folder of here.filter((one) => !goes.has(one))) {
    const same = saved.filter((version) => numberOf(version) === folder && !chosen(version));
    if (same.length === 1) goes.set(folder, same[0]);
    if (same.length > 1) same.forEach((version) => twins.add(version));
  }
  const [newest] = saved;
  const free = here.filter((folder) => !goes.has(folder));
  const isPlaced = (version: string) => [...goes.values()].includes(version);
  // Older folders are part of a question about the newest one, and no answer without it.
  const wants = isPlaced(newest) || twins.has(newest) || lacksFolder || !free.includes(first) || !fits(newest, first) ? [] : home ? [home] : free.filter((folder) => fits(newest, folder));
  if (wants.length === 1) goes.set(wants[0], newest);

  const filled = [...goes.keys()].sort(newestFirst);
  const unfilled = filled.length === 0 ? [] : here.filter((folder) => !goes.has(folder) && (folder === home || newestFirst(folder, filled[0]) < 0));
  const placeOf = (version: string, folder: string) => ({ targetInstanceId: folderOf(id, folder), version: folder, restoreTarget: `${versionOf(id, version)}=${folderOf(id, folder)}` });
  return saved.map((version): VersionRow => {
    const folder = here.find((one) => goes.get(one) === version);
    const raw = numberOf(version);
    const choices = here.filter((one) => one !== folder && fits(version, one)).sort(newestFirst).map((one) => placeOf(version, one));
    const [other] = choices;
    const awaits = !folder && !twins.has(version) && (here.length === 0 || (lacksFolder && !saved.some((one) => isPlaced(one) && newestFirst(one, version) <= 0)));
    const row: VersionRow = {
      captureId: versionOf(id, version),
      sourceInstance: { id: `saved-${id}-${version}`, detectorId: 'folder', rawVersion: raw, normalizedVersion: raw, evidence: { type: 'path' } },
      targetCandidates: here.map((one) => ({ id: folderOf(id, one), moduleId: id, detectorId: 'folder', rawVersion: one, normalizedVersion: one, evidence: { type: 'path' }, restoreModuleRevision: 'r' })),
      ...(installed ? { installedVersion: installed } : {}),
      ...(lacksFolder && (awaits || version === newest) ? { installedWithoutFolder: true } : {}),
      ...(saved.length > 1 ? { savedVersions: saved.map(numberOf) } : {}),
      ...(choices.length > 0 ? { folderChoices: choices } : {}),
      ...(version === newest && unfilled.length > 0 ? { unfilledFolders: unfilled.map((one) => (fits(version, one) ? placeOf(version, one) : { targetInstanceId: folderOf(id, one), version: one })) } : {}),
    };
    if (folder) {
      return { ...row, status: 'planned', targetInstanceId: folderOf(id, folder), ...(folder === raw ? {} : { folderVersion: folder }), label: folder === raw ? 'Compatible' : 'Other version',
        message: folder === raw ? 'Settings are compatible with the selected target.' : `These settings are from version ${raw}, and the folder on this computer is from ${folder}. The app may ignore a part of them.`,
        ...(!installed && !chosen(version) && newestFirst(folder, raw) > 0 ? { remediation: 'If you use a newer version, start it once and close it. Then restore again.' } : {}) };
    }
    if (twins.has(version)) return { ...row, status: 'failed', reason: 'target_collision', label: 'Not restored', message: 'Two saved versions have the same number.', remediation: `Repeat the command with --restore-target ${other.restoreTarget}.` };
    if (awaits) {
      return { ...row, status: 'skipped', reason: 'first_start_needed', label: 'Not restored', message: `${id} has no settings folder yet.`,
        remediation: `Start the application once and close it. Then restore its settings alone: endstate restore --enable-restore --restore-filter ${id}` };
    }
    if (version === newest && wants.length > 1) return { ...row, status: 'skipped', reason: 'ambiguous_target_instance', resolution: 'unknown', label: 'Choose a target', message: 'Several folders can take these settings.' };
    return { ...row, status: 'skipped', reason: fits(version, first) ? 'other_version_chosen' : 'only_another_folder_fits', label: 'Not restored',
      ...(other ? { targetInstanceId: other.targetInstanceId, remediation: `To restore version ${raw} instead, repeat the command with --restore-target ${other.restoreTarget}.` } : {}), message: `Version ${raw} stays in the save.` };
  });
}

/** The saved sets of a module without versions. A setup can give them their own IDs. */
function setsOf({ entries = [] }: FakeModule): VersionRow[] {
  const named = entries.flatMap(({ type, captureId, configSetId }) => (type === 'config-set' && captureId ? [{ captureId, configSetId }] : []));
  return named.length > 0 ? named : [{}];
}

/** Files that come without any app. */
const isPlain = ({ settings, entries }: FakeModule): boolean => !settings && !!entries?.length && entries.every(({ type }) => type !== 'config-set');
/** What the setup has of a module. A saved set names no place on this computer, because the engine chooses it. */
const entriesOfModule = ({ id, entries, settings, versions, name }: FakeModule): RestoreEntryRow[] =>
  (entries ?? (settings ? [] : versions ? versions.saved.map((version) => ({ type: 'config-set', source: `configs/${id}/${version}`, captureId: versionOf(id, version) })) : [{ type: 'config-set', source: `configs/${id}` }]))
    .map((entry) => ({ ...(entry.type === 'config-set' ? { captureId: captureOf(id), configSetId: 'default' } : {}), ...entry, module: id, ...(name ? { displayName: name } : {}) }));
const isFile = ({ type }: RestoreEntryRow): boolean => type !== 'config-set';
const filesIn = (rows: readonly RestoreEntryRow[]): number => rows.filter(isFile).length;
const entriesOfPlain = (module: FakeModule | undefined): RestoreEntryRow[] => (module ? entriesOfModule(module).filter(isFile) : []);
/** The engine's list of modules has those with plain files that `--only` leaves, and no list when there are none. */
function modulesWithFiles({ modules = [], own = [] }: FakeSetup, isNamed: (module: FakeModule) => boolean) {
  const claimed = [...new Set(own.flatMap(({ claimedModule }) => claimedModule ?? []))].filter((id) => !modules.some((module) => module.id === id));
  return [
    ...modules.filter(isNamed).map((module) => ({ id: module.id, displayName: module.name ?? module.id, entryCount: filesIn(entriesOfModule(module)) + filesIn(own.filter(({ claimedModule }) => claimedModule === module.id)) })),
    ...claimed.filter((id) => isNamed({ id, owners: [id.replace(/^apps\./, '')] })).map((id) => ({ id, displayName: id, entryCount: filesIn(own.filter(({ claimedModule }) => claimedModule === id)) })),
  ].filter(({ entryCount }) => entryCount > 0);
}

/** What a command with these lists says of every row of the setup, in the order of the setup. */
function rowsWith({ apps: listed, modules = [], own = [], ownStart = [], locked, oneTime }: FakeSetup, { only, filter, restores, showsAll, setsUp, targets }: Lists) {
  const inRun = (id: string) => !only || only.includes(id);
  /** After the one-time setup the run installs them like any other app. */
  const apps = setsUp && oneTime === 'works' ? listed.map((row) => (waitsForSetup(row) ? { ...row, status: 'to_install' as const, reason: undefined } : row)) : listed;
  const ownersOf = ({ owners = [] }: FakeModule) => apps.filter(({ id }) => owners.includes(id));
  /** `--only` names the module itself, or an app that has it. The filter names it too when no app has it; a preference always has one. */
  const isNamed = (module: FakeModule) => !only || only.includes(module.id)
    || ownersOf(module).some(({ id }) => only.includes(id)) || (ownersOf(module).length === 0 && !module.settings && !!filter?.includes(module.id));
  const passes = (word: string) => !filter || filter.includes(word);
  /**
   * The lists name the settings and leave out their app. The engine then writes no preference, and no saved set whose
   * app only its package shows. Plain files come all the same. What is installed changes nothing here.
   */
  const lacksApp = (module: FakeModule) => !isPlain(module) && !module.folder && ownersOf(module).length > 0 && !ownersOf(module).some(({ id }) => inRun(id));
  /** The app of the settings is not on this computer, and this run does not install it. */
  const arrives = ({ id, status, driver, source }: ApplyAction) => (source === 'msstore' && status === 'to_install') || (status === 'to_install' && !locked && driver !== 'manual' && inRun(id));
  /** The same package under another entry. */
  const leadOf = (app: ApplyAction) => apps.find(({ id }) => id === app.mapping?.carriedBy) ?? app;
  const findsNoApp = (module: FakeModule) => !isPlain(module) && ownersOf(module).length > 0 && ownersOf(module).map(leadOf).every((app) => app.status !== 'present' && !arrives(app));
  const chosen = modules.filter((module) => isNamed(module) && passes(module.id));
  const comes = (module: FakeModule) => restores && chosen.includes(module) && !lacksApp(module);
  // The setup's own part comes all or not at all, and only its own word brings it into a run with a list.
  const isOwnChosen = filter ? filter.includes(OWN_WORD) : !only;
  const ownComes = restores && isOwnChosen;
  // Files that name a module which the catalogue does not confirm for them bring its older sets with them.
  const claimed = [...new Set(own.flatMap(({ type, claimedModule }) => (claimedModule && type !== 'config-set' ? [claimedModule] : [])))]
    .filter((id) => !modules.some((module) => module.id === id));

  // A saved set whose app is in no catalogue. The engine finds no place for it, and names the app that the file names.
  const unknownSets = own.filter(({ type, claimedModule }) => type === 'config-set' && claimedModule);
  const isUnknownChosen = ({ claimedModule }: RestoreEntryRow) => (filter ? filter.includes(claimedModule!) : !only || only.includes(claimedModule!));

  const obstacleOf = (module: FakeModule) => {
    if (module.fails) return { status: 'skipped', reason: module.fails };
    if (module.settings && !module.owners?.length) return { status: 'skipped', reason: 'setting_owner_unavailable' };
    if (module.open) return { status: 'skipped', reason: 'app_running' };
    if (chosen.includes(module) && findsNoApp(module)) return { status: 'skipped', reason: module.settings ? 'setting_owner_unavailable' : 'target_not_detected' };
    return undefined;
  };
  /** The command acts on both, and nothing else stops them. */
  const isWritten = (module: FakeModule) => chosen.includes(module) && !lacksApp(module) && !obstacleOf(module);
  const collides = (module: FakeModule) => isWritten(module) && modules.some((other) => (other.id === module.collides || other.collides === module.id) && isWritten(other));
  const stateOf = (module: FakeModule, failed: string) => obstacleOf(module) ?? (collides(module) ? { status: 'failed', reason: failed } : { status: 'planned' });
  /** The engine makes one set of the plain files of a module, also beside its preferences. No app has to be there for them. */
  const comesPlain = (module: FakeModule) => restores && chosen.includes(module);
  return {
    ownComes,
    isNamed,
    lacksApp: (id: string) => modules.some((module) => module.id === id && lacksApp(module)),
    isChosen: (id: string) => chosen.some((module) => module.id === id) || (isOwnChosen && claimed.includes(id)) || unknownSets.some((entry) => entry.claimedModule === id && isUnknownChosen(entry)),
    comes,
    actions: apps.map((app): Said<ApplyAction> => {
      // Without the row that has the package, this one takes it.
      const carrier = app.reason === 'duplicate_package' ? app.mapping?.carriedBy : undefined;
      return { acts: inRun(app.id), row: carrier && !inRun(carrier) ? { ...app, status: 'to_install', reason: 'missing', mapping: undefined } : app };
    }),
    configResolutions: [
      ...modules.filter(({ settings }) => !settings).flatMap((module) => {
        const state = { message: module.fails ? `The engine says ${module.fails}.` : isPlain(module) ? '' : 'Settings are compatible with the selected target.', ...stateOf(module, 'target_collision') };
        return (module.versions ? versionRows(module, targets) : setsOf(module)).map((row) => setOf(module.id, isPlain(module), comes(module), state.status === 'planned' ? { ...state, ...row, ...(isPlain(module) && module.start ? STARTS : {}) } : { ...row, ...state }));
      }),
      ...modules.filter((module) => module.settings && filesIn(entriesOfModule(module)) > 0).map((module) => setOf(module.id, true, comesPlain(module), module.start ? STARTS : { status: 'planned' })),
      ...claimed.map((id) => setOf(id, true, ownComes, ownStart.includes(id) ? STARTS : { status: 'planned' })),
      ...unknownSets.map((entry) => setOf(entry.claimedModule!, false, restores && isUnknownChosen(entry), {
        ...(entry.captureId ? { captureId: entry.captureId, configSetId: entry.configSetId } : {}),
        resolution: 'unknown', status: 'skipped', reason: 'target_not_detected', message: 'No target instance was detected for these settings.',
      })),
    ],
    settings: modules.flatMap((module) => (module.settings ?? []).map((preference): Said<PortableSettingResult> => ({
      acts: comes(module),
      row: { ...preference, moduleId: module.id, appId: module.owners?.[0] ?? '', class: 'exact', ...(module.start === 'all' ? { status: 'skipped', reason: 'app_migration_pending' } : stateOf(module, 'conflicting_handlers')) } as PortableSettingResult,
    }))),
    restoreEntries: [
      ...modules.flatMap((module) => entriesOfModule(module).map((row): Said<RestoreEntryRow> => ({ acts: chosen.includes(module) && (restores || !showsAll), row }))),
      // A saved set is never the setup's own.
      ...own.map((entry): Said<RestoreEntryRow> => (unknownSets.includes(entry)
        ? { acts: isUnknownChosen(entry) && (restores || !showsAll), row: { source: `configs/${entry.claimedModule}`, captureId: captureOf(entry.claimedModule!), configSetId: 'default', ...entry } }
        : { acts: isOwnChosen && (restores || !showsAll), row: entry })),
    ],
  };
}

const UNCHECKED_HOME = 'This setup brings its own Home Manager configuration. The preview did not evaluate it.';

/** The engine asks no other source, and starts no Home Manager, for what the lists leave out. */
function unasked(setup: FakeSetup) {
  const isElsewhere = ({ source, status }: ApplyAction) => source === 'msstore' && status === 'to_install';
  const waits = new Set(setup.apps.filter(isElsewhere).map(({ id }) => id));
  const ofModule = new Map((setup.modules ?? []).map((module) => [module.id, module]));
  const isWaiting = ({ moduleId, status, reason }: ConfigResolution) => (status === 'planned' && (ofModule.get(moduleId)?.home || ofModule.get(moduleId)?.asks))
    || ((status === 'planned' || reason === 'target_not_detected') && ofModule.get(moduleId)?.owners?.some((id) => waits.has(id)));
  return {
    app: (row: ApplyAction): ApplyAction => (isElsewhere(row) ? { ...row, status: 'unknown', reason: 'not_checked' } : row),
    set: (row: ConfigResolution): ConfigResolution => (isWaiting(row) ? { ...row, status: 'skipped', reason: 'not_checked' } : row),
  };
}

export function answerOf(setup: FakeSetup, command: string, args: readonly string[]): Answer {
  const { apps, modules = [], own = [], networkPaths = [] } = setup;
  const only = listOf(args, '--only');
  const filter = listOf(args, '--restore-filter');
  const restores = command === 'plan' || args.includes('--enable-restore');
  const dryRun = args.includes('--dry-run');
  const showsAll = args.includes('--show-left-out');

  const expected = wordOf(args, '--expect-manifest-hash');
  if (expected !== undefined && expected !== hashOf(setup)) return failure('The setup file is not the one that you looked at.', 'MANIFEST_CHANGED');
  if (showsAll && command === 'apply' && !dryRun) return failure('--show-left-out needs --dry-run.');
  if ((only?.length === 0 || filter?.length === 0) && !showsAll) return failure('An empty list selects nothing.');
  if (only) {
    if (!apps.every(({ id }) => canName(id))) return failure('--only cannot name every app of this file.');
    const known = new Set([...apps.flatMap(({ id, standsFor = id }) => [id, standsFor]), ...modules.map(({ id }) => id), ...own.map(({ claimedModule }) => claimedModule)]);
    const unknown = only.filter((id) => !known.has(id));
    if (unknown.length) return failure(`--only references app ids not found in the manifest: ${unknown.join(', ')}`);
  }

  const idOf = ({ kind, name }: AdditionRow) => `${kind}:${name}`;
  const added = listOf(args, '--install-added');
  if (added && (added.length === 0 || added.some((id) => !setup.additions?.some((row) => idOf(row) === id)))) {
    return failure('--install-added names an extension or tool that is not in the save.', 'MANIFEST_VALIDATION_ERROR');
  }
  /** Only what the command names is installed. Everything else has no more to say than that nobody asked. */
  const additions = setup.additions?.map(({ afterApp, ...row }): AdditionRow => {
    if (dryRun) return { ...row, ...(afterApp ? { afterApp } : {}) };
    if (row.status === 'present') return row;
    return !added?.includes(idOf(row)) ? { kind: row.kind, name: row.name, version: row.version, source: row.source, status: 'not_asked' } : { ...row, reason: undefined, message: undefined, status: 'installed', ...setup.additionEnds?.[idOf(row)] };
  });

  const setsUp = !dryRun && args.includes('--bootstrap-backends');
  const targets = new Map(args.flatMap((arg, at) => (args[at - 1] === '--restore-target' ? [arg.split('=') as [string, string]] : [])));
  /** The plain files of the setup, by the module that the engine has for them. */
  const filesOf = (id: string) => [...entriesOfPlain(modules.find((module) => module.id === id)), ...own.filter((entry) => isFile(entry) && entry.claimedModule === id)];
  // A look finds out what the save does not have, and not what it cannot write.
  const endOf = (entry: RestoreEntryRow): FileEnd => {
    const end = setup.files?.[entry.target ?? ''] ?? 'restored';
    // Only a file of the setup itself is held back, also when the settings of an app have the same place.
    return (dryRun && end === 'failed') || (end === 'held' && !own.includes(entry)) ? 'restored' : end;
  };
  const withEnds = (sets: Array<Said<ConfigResolution>>) => sets.map((set): Said<ConfigResolution> => (
    set.row.configSetId === 'legacy' && set.row.status === 'planned' ? { ...set, row: { ...set.row, ...endOfFiles(filesOf(set.row.moduleId).map(endOf), true) } as ConfigResolution } : set));
  const rowsFor = (lists: Lists) => { const rows = rowsWith(setup, lists); return { ...rows, configResolutions: withEnds(rows.configResolutions) }; };
  const said = rowsFor({ only, filter, restores, showsAll, setsUp, targets });
  const whole = rowsFor({ restores: true });
  const without = unasked(setup);
  /** With `--show-left-out` a row that this command leaves out says what it says for the whole setup. */
  const list = <T extends object>(rows: Array<Said<T>>, all: Array<Said<T>>, leftOut: (row: T) => T = (row) => row): T[] =>
    (showsAll ? rows.map(({ row, acts }, index) => ({ ...(acts ? row : leftOut(all[index].row)), selected: acts })) : rows.filter(({ acts }) => acts).map(({ row }) => row));

  const warnings: CommandWarning[] = [...setup.warnings ?? []];
  const ownFiles = own.filter(({ type }) => type !== 'home-manager' && type !== 'config-set');
  if (restores && only) {
    for (const module of modules) {
      if (!module.settings && !module.owners?.length && !said.isNamed(module)) warnings.push({ code: 'only_settings_left_out', moduleId: module.id, message: `--only left out the settings of ${module.id}.` });
    }
    if (!filter && ownFiles.length) warnings.push({ code: 'only_settings_left_out', message: `--only left out ${ownFiles.length} restore entries that belong to no module.` });
    if (!filter && ownFiles.length < own.length) warnings.push({ code: 'only_settings_left_out', message: '--only left out the Home Manager configuration of the setup.' });
  }
  if (restores && filter && !filter.includes(OWN_WORD) && ownFiles.length) {
    warnings.push({ code: 'restore_entries_not_selected', message: `--restore-filter leaves out restore entries that belong to no module: ${ownFiles.length}.` });
  }

  // The engine speaks of the setup only when an app of this command needs it, and after a no it says nothing.
  if (setup.oneTime && !args.includes('--no-bootstrap') && said.actions.some(({ row, acts }) => acts && waitsForSetup(row))) {
    const code = setup.oneTime === 'terminal' ? 'backend_setup_manual' : setsUp ? 'backend_setup_failed' : 'backend_setup_required';
    const waiting = said.actions.filter(({ row, acts }) => acts && waitsForSetup(row)).length;
    warnings.push({ code, driver: 'nix', message: `${waiting === 1 ? '1 program needs' : `${waiting} programs need`} a setup that happens once on this computer.` } as CommandWarning);
  }

  for (const module of modules) {
    if (module.start === 'all' && module.settings && said.settings.some(({ row, acts }) => acts && row.moduleId === module.id)) {
      warnings.push({ code: 'app_migration_pending', message: `${module.name ?? module.id} makes its settings file at its first start.` });
    }
  }

  if (setup.onlySecrets && ((setup.saysAll && dryRun && showsAll) || (restores && (!filter || filter.includes(OWN_WORD)) && (!only || filter)))) {
    warnings.push({ code: 'home_manager_secrets_not_placed', message: 'The secrets of this setup do not come.' });
  }

  const manifest = { path: '/test/setup.jsonc', name: 'setup', hash: hashOf(setup) };
  const inRun = said.actions.filter(({ acts }) => acts).map(({ row }) => row);
  const some = <T>(name: string, rows: T[]) => (rows.length ? { [name]: rows } : {});
  if (command === 'plan' && args.includes('--target')) {
    const names = [...modules.map(({ id, name }) => [id, name ?? id]), ...Object.entries(setup.names ?? {})];
    return { events: [], error: null, data: { manifest, actions: [], modules: names.map(([moduleId, displayName]) => ({ moduleId, displayName, appIds: [], files: 1 })) } };
  }
  if (command === 'plan') {
    // The plan has words of its own for what `apply` says as `status`.
    const staying = some('staying', setup.staying ?? []);
    const planned = ({ status, name, message, ...row }: ApplyAction & { selected?: boolean }) => ({
      ...row, type: 'app', currentStatus: status === 'to_install' ? 'missing' : status, plannedAction: status === 'to_install' ? 'install' : 'skip',
      ...(name ? { displayName: name } : {}), ...(message ? { message } : {}),
    });
    return { events: [], error: null, data: { manifest, actions: list(said.actions, whole.actions).map(planned), ...some('restoreEntries', list(said.restoreEntries, whole.restoreEntries)), ...staying, ...some('networkPaths', networkPaths), ...some('warnings', warnings) } };
  }
  if (command === 'verify') {
    return { events: [], error: null, data: { manifest, summary: { total: inRun.length, pass: inRun.length, fail: 0 }, results: inRun.map(({ id }) => ({ type: 'app', id, status: 'pass' })) } };
  }

  /** A run installs nothing that a person gets themselves. It looks whether it is there. */
  const ran = (row: ApplyAction): ApplyAction => {
    if (row.reason === 'network_path_not_checked' && !dryRun) {
      return setup.onNetwork?.includes(row.id) ? { ...row, status: 'present', reason: undefined, message: undefined, manual: null } : { ...row, reason: 'manual_required' };
    }
    if (row.status !== 'to_install') return row;
    if (row.driver === 'manual' || row.reason === 'manual_required') return dryRun ? row : { ...row, status: 'skipped', reason: 'manual_required' };
    if (setup.locked) return { ...row, status: 'failed', reason: 'install_failed', message: setup.locked };
    const { gone: _gone, ...end } = setup.ends?.[row.id] ?? {};
    return dryRun ? row : { ...row, status: 'installed', reason: undefined, ...end };
  };
  const isTold = (row: ApplyAction) => dryRun || waitsForSetup(row) || !setup.ends?.[row.id]?.gone;
  /** The run was to install the app of these settings, and it is not there. Only plain files come without it. */
  const missesApp = (id: string) => {
    const module = modules.find((one) => one.id === id);
    const owners = said.actions.map(({ row }) => row).filter((app) => module?.owners?.includes(app.id)).map((app) => apps.find((lead) => lead.id === app.mapping?.carriedBy) ?? app);
    return !dryRun && !!module && !module.folder && !isPlain(module) && owners.length > 0 && owners.some((app) => inRun.includes(app) && app.status === 'to_install')
      && !owners.some((app) => { const { status, addedOnFailure } = inRun.includes(app) ? ran(app) : app; return status === 'present' || status === 'installed' || addedOnFailure || !isTold(app); });
  };
  /** A run does it. It also names the settings that it leaves out, with the reason. */
  const done = <T extends { status: string; moduleId: string; reason?: string | null }>({ row, acts }: Said<T>, end: string, off: string, lacksApp: string): T => {
    // The engine always has a reason for a set, also when it is none.
    const none = 'captureId' in row ? null : undefined;
    if (!acts) return { ...row, status: 'skipped', reason: !said.isChosen(row.moduleId) ? 'restore_filtered' : restores ? lacksApp : off };
    if ((row as { configSetId?: string }).configSetId === 'legacy' && !row.reason) return dryRun ? row : { ...row, reason: none, ...endOfFiles(filesOf(row.moduleId).map(endOf), false) };
    const arrives = row.reason === 'target_not_detected' && modules.some(({ id, owners = [] }) => id === row.moduleId && inRun.some((app) => owners.includes(app.id) && app.status === 'to_install'));
    if (dryRun || !(row.status === 'planned' || arrives)) return row;
    if (missesApp(row.moduleId)) return { ...row, status: 'skipped', reason: lacksApp };
    return { ...row, status: end, reason: none, ...modules.find(({ id }) => id === row.moduleId)?.end };
  };
  const bringsHome = restores && said.ownComes && ownFiles.length < own.length;
  const activates = bringsHome || (restores && modules.some((module) => module.home && said.comes(module)));
  // A look does not run the Nix code that a setup brings.
  const unchecked = dryRun && bringsHome ? 'home_manager_not_evaluated' : undefined;
  if (unchecked) warnings.push({ code: unchecked, message: UNCHECKED_HOME });
  if (said.ownComes) {
    for (const { target = '' } of own.filter((entry) => endOf(entry) === 'held')) {
      warnings.push({ code: 'restore_entry_beside_module', target, message: `${target} is not restored, because an app of this setup has its settings at that place, in it or around it. It stays in the setup.`,
        terminalHint: 'To restore it, run the command again with --restore-filter _manifest.' });
    }
  }
  for (const { id, open, settings } of modules) {
    if (open && settings && restores && said.isChosen(id)) warnings.push({ code: 'app_running', moduleId: id, message: `Close ${id}, and set up again.` } as CommandWarning);
  }
  const rows = inRun.map(ran).filter(isTold);
  const failedApps = rows.filter(({ status }) => status === 'failed').length;
  const asAsked = rows.every(({ status, reason }) => status !== 'failed' && (status !== 'skipped' || reason === 'excluded_by_profile'));
  const data: Partial<EndstateApplyData> & Record<string, unknown> = {
    manifest, dryRun, outcome: 'complete', ...(dryRun ? {} : { stateRunId: 'setup-run' }),
    summary: { total: rows.length, success: rows.length - failedApps, skipped: 0, failed: failedApps },
    actions: showsAll ? list(said.actions.map(({ row, acts }) => ({ acts, row: acts ? ran(row) : row })), whole.actions, (row) => ran(without.app(row))) : rows,
    ...some('restoreModulesAvailable', modulesWithFiles(setup, said.isNamed)),
    configModuleMap: Object.fromEntries(modules.flatMap(({ id, owners = [] }) => apps.filter((app) => app.ref && owners.includes(app.id)).map(({ ref }) => [ref!, id]))),
    // Only packages that a module knows, and a module knows those of Winget and Chocolatey.
    packageModuleMap: Object.fromEntries(apps.flatMap(({ id: appId, ref, driver }) => {
      const ids = modules.filter(({ owners = [] }) => owners.includes(appId)).map(({ id }) => id);
      const key = driver === 'chocolatey' ? `chocolatey:${ref?.toLowerCase()}` : driver === 'winget' || driver === 'msstore' ? `winget:${ref}` : null;
      return ref && key && ids.length > 0 ? [[key, ids]] : [];
    })),
    ...some('restoreEntries', showsAll ? list(said.restoreEntries, whole.restoreEntries) : said.restoreEntries.map(({ row, acts }) => ({ ...row, selected: acts }))),
    ...some('configResolutions', showsAll ? list(said.configResolutions, whole.configResolutions, without.set) : said.configResolutions.map((set) => done(set, 'restored', 'restore_not_enabled', 'target_not_detected'))),
    ...some('settings', showsAll ? list(said.settings, whole.settings) : said.settings.filter(({ acts, row }) => acts || said.isChosen(row.moduleId))
      .map((set) => done(set, 'applied', said.lacksApp(set.row.moduleId) ? 'setting_owner_unavailable' : set.row.reason ?? 'restore_disabled', 'setting_owner_unavailable'))),
    ...(activates ? { homeManager: { flake: './home#user', activated: !dryRun, ...(unchecked ? { reason: unchecked, message: 'Would activate home-manager configuration. The preview did not check it.' } : {}) } } : {}),
    ...(setup.saysAll && dryRun ? some('networkPaths', networkPaths) : {}),
    ...some('staying', setup.staying ?? []),
    ...some('additions', additions ?? []),
    ...some('warnings', warnings),
  };
  const events: Array<Record<string, unknown>> = [
    { event: 'phase', phase: dryRun ? 'plan' : 'apply' },
    ...rows.map((row) => ({
      event: 'item', id: row.status === 'skipped' ? row.id : row.ref ?? row.id, driver: row.driver ?? 'winget', status: row.status, reason: row.reason ?? null, name: row.name,
      ...(row.message ? { message: row.message } : {}), ...(row.rebootRequired ? { rebootRequired: true } : {}),
    })),
  ];
  if (activates) {
    events.push({ event: 'phase', phase: 'config' }, { event: 'item', id: './home#user', name: 'home-manager', driver: 'nix', status: dryRun ? 'would_configure' : 'configured', reason: unchecked ?? '' });
  }
  /** The engine tells of each file that it writes, and names a module only when it has one. A set that something stops has no files to tell of. */
  const tell = (moduleId: string, rows: RestoreEntryRow[]) => {
    for (const row of rows) {
      const item = {
        event: 'restore-item', id: `${row.source} -> ${row.target}`, module: moduleId, restorer: row.type, source: row.source ?? '', target: row.target ?? '', backupPath: null, targetExisted: !!row.target && !!setup.here?.includes(row.target),
        ...(moduleId ? { captureId: captureOf(moduleId), configSetId: 'legacy' } : {}),
      };
      events.push({ ...item, status: 'restoring', reason: null }, { ...item, ...FILE_SAYS[endOf(row)] });
    }
  };
  for (const { row, acts } of said.configResolutions) if (acts && row.configSetId === 'legacy' && (row.status === 'planned' || !row.reason || row.reason === 'already_up_to_date')) tell(row.moduleId, filesOf(row.moduleId));
  const ordinary = said.ownComes ? own.filter((entry) => isFile(entry) && !entry.claimedModule && !/^home-manager/.test(entry.type)) : [];
  tell('', ordinary);
  const asked = (additions ?? []).filter((row) => !dryRun && added?.includes(idOf(row)));
  if (asked.length > 0) events.push({ event: 'phase', phase: 'additions' });
  for (const row of asked) {
    const item = { event: 'item', id: idOf(row), driver: row.kind, name: row.name };
    events.push({ ...item, status: 'installing', reason: null }, { ...item, status: row.status === 'installed' ? 'installed' : 'failed', reason: row.status === 'installed' ? null : row.reason ?? row.status });
  }
  const wasAsked = ({ status, reason }: { status: string; reason?: string | null }) =>
    ['planned', 'restored', 'applied', 'present'].includes(status) || ['restore_filtered', 'restore_not_enabled', 'restore_disabled', 'already_up_to_date'].includes(reason ?? '');
  // A saved version that stays behind is a part that did not come only when it is newer than the one that did.
  const isOlder = ({ moduleId, reason, sourceInstance }: ConfigResolution) => ['other_version_chosen', 'only_another_folder_fits'].includes(reason ?? '')
    && data.configResolutions!.some((row) => row.moduleId === moduleId && ['planned', 'restored'].includes(row.status) && newestFirst(row.sourceInstance!.rawVersion, sourceInstance!.rawVersion) <= 0);
  const isWhole = asAsked && asked.every(({ status }) => status === 'installed') && ordinary.every((entry) => !['failed', 'not_in_save', 'held'].includes(endOf(entry))) && [...(data.configResolutions ?? []).filter((row) => !isOlder(row)), ...data.settings ?? []].every(wasAsked);
  data.outcome = !isWhole ? 'partial' : dryRun ? 'preview' : 'complete';
  return { events, error: null, data };
}
