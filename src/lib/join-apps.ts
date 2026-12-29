/**
 * One row and one count per app.
 *
 * A capture can list one app once for each source it came from: winget and the Microsoft Store, or winget and
 * Chocolatey. The engine keeps one action per manifest entry; the functions here join those entries for display.
 * They also answer for the one app that the desktop app knows about without the engine: itself.
 */

import type { ApplyAction, CommandWarning, EndstateVerifyData } from '@/types';
import { isAppEvent } from './app-event-kind';
import type { AppEvent } from './apply-utils';
import { managerName, oneLine, plainName } from './setup-text';
import { splitPackageIdentity } from './source-inventory';
import { ownEntry } from './own-entry';

/** Endstate's own catalogue module. The engine never reports the app present on Linux or macOS (cli-json-contract.md). */
const THIS_APP_MODULE = 'apps.endstate';
export const THIS_APP_TEXT = 'You are using it now.';

export interface JoinContext {
  configModuleMap?: Record<string, string>;
  packageModuleMap?: Record<string, string[]>;
  /** Linux or macOS, where an Endstate entry is this running app. */
  runningOnUnix?: boolean;
}

/** The manifest entries of the app itself, without those of the apps that come with it. */
export const entriesOfApp = (row: ApplyAction): ApplyAction[] => row.entries ?? [row];

/** The manifest entries behind a row. */
export function entriesOf(row: ApplyAction): ApplyAction[] {
  return [...entriesOfApp(row), ...(row.carried ?? []).flatMap(entriesOfApp)];
}

export function allEntries(rows: ApplyAction[] | undefined): ApplyAction[] | undefined {
  return rows?.flatMap(entriesOf);
}

/** The sources of a row that are not the standard one of their driver, as the engine names them. */
export function otherSourcesOf(row: ApplyAction): string[] {
  return [...new Set(entriesOf(row).flatMap(entry => entry.otherSource || []))];
}

/** The place on a network where a run looks for this app. The engine leaves it alone until the run. */
export const networkPlaceOf = (entry: ApplyAction): string | undefined =>
  entry.reason === 'network_path_not_checked' ? entry.manual?.verifyPath || entry.message || '' : undefined;

/** The entry has another source, or a place on a network. The person has to say yes to it. */
export const waitsForYes = (entry: ApplyAction): boolean => !!entry.otherSource || networkPlaceOf(entry) !== undefined;

/**
 * The name is the package itself, or a winget package with spaces for its dots. Other managers have packages of two
 * makers under names that look the same, so there a name is never close enough.
 */
const namesPackage = (name: string, { driver, ref }: ApplyAction): boolean =>
  [name, ...((driver || 'winget') === 'winget' ? [name.split(' ').join('.')] : [])].some(text => text.toLowerCase() === ref?.toLowerCase());

/** The packages of a row, when the `name` that the list shows does not name one of them. */
export function packagesOf(row: ApplyAction, name: string): string[] {
  const packages = entriesOf(row).filter(entry => entry.ref);
  return packages.every(entry => namesPackage(name, entry)) ? [] : [...new Set(packages.flatMap(entry => entry.ref || []))];
}

/** Where each entry of a row comes from: its other source, or else its package manager. */
export function sourcesOf(row: ApplyAction): string[] {
  return [...new Set(entriesOf(row).flatMap(entry => {
    // The mapping names the package on the system that the setup was made on, not the one that the run takes here.
    const source = sourceOf({ ...entry, mapping: undefined });
    return entry.otherSource || (source ? labelOf(source) : []);
  }))];
}

/** The rows of each name, for a list that is asked about each of its rows. */
const namesakes = new WeakMap<readonly ApplyAction[], Map<string, ApplyAction[]>>();
function sameName(name: string, rows: readonly ApplyAction[]): readonly ApplyAction[] {
  let all = namesakes.get(rows);
  if (!all) {
    all = new Map();
    for (const row of rows) {
      const own = plainName(row.name);
      all.set(own, [...(all.get(own) ?? []), row]);
    }
    namesakes.set(rows, all);
  }
  return all.get(name) ?? [];
}

/** The sources of a row, when another row has the same name and other sources: only they tell the two apps apart. */
export function namesakeSources(row: ApplyAction, rows: readonly ApplyAction[]): string[] {
  const name = plainName(row.name);
  const all = name ? sameName(name, rows) : [];
  if (all.length === 0 || (all.length === 1 && all[0] === row)) return [];
  const sources = sourcesOf(row);
  return all.some(other => sourcesOf(other).join() !== sources.join()) ? sources : [];
}

/** The package managers of a row, unless each is the usual one of this system. */
export function unusualManagersOf(row: ApplyAction, runningOnUnix: boolean): string[] {
  const managers = entriesOf(row).flatMap(({ driver, ref }) => (ref && driver && driver !== 'manual' ? driver : []));
  return managers.every(manager => manager === (runningOnUnix ? 'nix' : 'winget')) ? [] : [...new Set(managers.map(manager => labelOf({ manager })))];
}

/** The versions that the setup asks for. Nix takes the version in the address of the package, and no other. */
export function versionsOf(row: ApplyAction): string[] {
  const asks = ({ status, driver }: ApplyAction) => (status === 'to_install' || status === 'failed') && driver !== 'nix';
  return [...new Set(entriesOf(row).flatMap(entry => (asks(entry) && entry.version) || []))];
}

interface Source {
  manager: string;
  ref: string;
}

/** The winget source takes these as Microsoft Store products (engine `packagesource`). */
const STORE_ID = /^(9|XP)[A-Z0-9]{10,}$/;
// nosemgrep: ep-word-set-hint-js -- names of systems in an answer of the engine
const SOURCE_SYSTEMS = new Set(['linux', 'darwin', 'windows']);
const SOURCE_LABELS: Record<string, string> = {
  winget: 'winget', msstore: 'Microsoft Store', chocolatey: 'Chocolatey', nix: 'Nix', brew: 'Homebrew', flatpak: 'Flatpak',
};

function labelOf({ manager }: Pick<Source, 'manager'>): string {
  return ownEntry(SOURCE_LABELS, manager) ?? managerName(manager);
}

/** Where an entry comes from. A plan for another system says it in `mapping.sourceId`, any other by ref and driver. */
function sourceOf(entry: ApplyAction): Source | null {
  const identity = splitPackageIdentity(entry.mapping?.sourceId);
  let source: Source;
  if (identity) {
    // `<os>:<manager>:<name>` is a package of the source system's own list.
    const own = SOURCE_SYSTEMS.has(identity.manager) ? splitPackageIdentity(identity.name) : null;
    source = own ? { manager: own.manager, ref: own.name } : { manager: identity.manager, ref: identity.name };
  } else if (entry.ref && entry.driver !== 'manual') {
    source = { manager: entry.driver || 'winget', ref: entry.ref };
  } else {
    return null;
  }
  if (source.manager === 'winget' && (entry.source === 'msstore' || STORE_ID.test(source.ref))) source.manager = 'msstore';
  return source;
}

/**
 * The one name that winget and Chocolatey can share: Chocolatey's id, or a winget id that says one name twice
 * (`Name.Name`). No other part of a name is compared, so two apps that only sound alike stay apart.
 */
function flatName({ manager, ref }: Source): string | null {
  const lower = ref.toLowerCase();
  if (manager === 'chocolatey') return lower;
  const parts = lower.split('.');
  return manager === 'winget' && parts.length === 2 && parts[0] === parts[1] ? parts[0] : null;
}

/** The modules that the engine knows for the package of this entry. */
export function modulesOf(entry: ApplyAction, { configModuleMap, packageModuleMap }: Omit<JoinContext, 'runningOnUnix'>): string[] {
  if (entry.mapping?.moduleId) return [entry.mapping.moduleId];
  const source = sourceOf(entry);
  if (!source) return [];
  const winget = source.manager === 'winget' || source.manager === 'msstore';
  const key = winget ? `winget:${source.ref}`
    : source.manager === 'chocolatey' ? `chocolatey:${source.ref.toLowerCase()}` : null;
  const owner = winget ? ownEntry(configModuleMap, source.ref) : undefined;
  return ownEntry(packageModuleMap, key) ?? (owner ? [owner] : []);
}

interface Group {
  members: Member[];
  module?: string;
  /** The one ref this app has in each package manager. */
  refs: Map<string, string>;
}

interface Member {
  entry: ApplyAction;
  source: Source | null;
  module?: string;
  group: Group;
}

/** Join two groups, unless that would put two modules, or two packages of one manager, into one app. */
function merge(into: Group, from: Group): boolean {
  if (into === from) return true;
  if (into.module && from.module && into.module !== from.module) return false;
  for (const [manager, ref] of from.refs) {
    if (into.refs.has(manager) && into.refs.get(manager) !== ref) return false;
  }
  into.module ??= from.module;
  for (const [manager, ref] of from.refs) into.refs.set(manager, ref);
  for (const member of from.members) member.group = into;
  into.members.push(...from.members);
  return true;
}

function mergeByKey(members: Member[], keysOf: (member: Member) => string[]): void {
  const seen = new Map<string, Member[]>();
  for (const member of members) {
    for (const key of keysOf(member)) {
      const peers = seen.get(key) ?? [];
      peers.some(peer => merge(peer.group, member.group));
      seen.set(key, [...peers, member]);
    }
  }
}

/** Modules that name two programs of one manager here (a suite and its tray tool). Their id joins nothing. */
function severalProgramModules(members: Member[]): Set<string> {
  const firstRef = new Map<string, string>();
  const several = new Set<string>();
  for (const { module, source } of members) {
    if (!module || !source) continue;
    const key = JSON.stringify([module, source.manager]);
    const ref = source.ref.toLowerCase();
    const first = firstRef.get(key);
    if (first === undefined) firstRef.set(key, ref);
    else if (first !== ref) several.add(module);
  }
  return several;
}

const DECISIONS = new Set([
  'consent_required', 'unfree_consent_required', 'conflicting_choices', 'alternative_not_available',
  'ambiguous_install', 'user_denied',
]);

/** What matters most to the person: a failure, then a decision, then an install, then present, then left behind. */
function rank(status: string | null | undefined, reason: string | null | undefined): number {
  if (status === 'failed') return 9;
  if (reason && DECISIONS.has(reason)) return 8;
  // A step that the person would take by hand matters only when no other source has the app.
  if (reason === 'manual_required' || status === 'manual') return 4;
  if (status === 'installing') return 7;
  if (status === 'to_install' || status === 'installed') return 6;
  if (status === 'present' || status === 'detected') return 5;
  // Cancelled, and any state that this app does not know, is never hidden behind another source.
  if (status !== 'skipped') return 8;
  if (reason === 'backend_unavailable') return 3;
  if (reason === 'excluded_by_profile') return 2;
  return reason === 'duplicate_package' ? 0 : 1;
}

/** The first item with the highest score. */
function best<T>(items: T[], score: (item: T) => number): T {
  return items.reduce((top, item) => (score(item) > score(top) ? item : top));
}

/** A name other than the ref, which is what the engine writes when it has no name. */
function hasOwnName({ entry, source }: Member): boolean {
  const name = entry.name?.toLowerCase();
  return !!name && ![entry.ref, source?.ref].some(value => value?.toLowerCase() === name);
}

/** This running app is here, with nothing to install, choose or skip. */
function asThisApp(entry: ApplyAction): ApplyAction {
  return { ...entry, status: 'present', reason: undefined, message: undefined, mapping: undefined, thisApp: true };
}

function rowFor(members: Member[], runningOnUnix: boolean): ApplyAction {
  // The engine never installs this app here. An entry with something left to do is not it, whatever the setup calls it.
  const self = runningOnUnix && members.some(member => member.module === THIS_APP_MODULE)
    && members.every(({ entry }) => entry.status === 'present' || (entry.status === 'skipped' && !waitsForYes(entry)));
  const entries = members.map(member => (self ? asThisApp(member.entry) : member.entry));
  if (entries.length === 1) return entries[0];
  // winget breaks a tie: the engine's settings map is keyed by winget ref.
  const lead = best(members.map((_, index) => index), index =>
    rank(entries[index].status, entries[index].reason) * 2 + (members[index].source?.manager === 'winget' ? 1 : 0));
  const named = hasOwnName(members[lead]) ? entries[lead] : entries[members.findIndex(hasOwnName)] ?? entries[lead];
  return { ...entries[lead], name: named.name, entries };
}

/** The rows of a run: one per app, where its first entry was. A row of one entry is that entry. */
export function joinAppActions(actions: ApplyAction[], context: JoinContext): ApplyAction[] {
  const members = actions.map(entry => {
    // A row that the engine made for settings is no app, and joins nothing.
    const source = entry.standsFor ? null : sourceOf(entry);
    const modules = entry.standsFor ? [] : modulesOf(entry, context);
    const module = modules.length === 1 ? modules[0] : undefined;
    const member = { entry, source, module } as Member;
    member.group = { members: [member], module, refs: new Map(source ? [[source.manager, source.ref.toLowerCase()]] : []) };
    return member;
  });

  const several = severalProgramModules(members);
  mergeByKey(members, ({ module }) => (module && !several.has(module) ? [`module:${module}`] : []));
  mergeByKey(members, ({ source }) => {
    if (!source) return [];
    const flat = flatName(source);
    return [`${source.manager}:${source.ref.toLowerCase()}`, ...(flat ? [`name:${flat}`] : [])];
  });

  const groups = new Map<Group, Member[]>();
  for (const member of members) groups.set(member.group, [...(groups.get(member.group) ?? []), member]);
  return withCarried([...groups.values()].map(group => rowFor(group, !!context.runningOnUnix)));
}

/** The engine skips an app whose package comes with another app, and names that one. The two are one row, because no run can bring the one and leave the other. */
function withCarried(rows: ApplyAction[]): ApplyAction[] {
  const byId = new Map<string, ApplyAction>();
  for (const row of rows) for (const { id, standsFor } of entriesOfApp(row)) if (!standsFor && !byId.has(id)) byId.set(id, row);
  /** The row that brings this app. An app that the run gets itself, or asks about, needs none. */
  const namedBy = (row: ApplyAction): ApplyAction | undefined => {
    if (row.thisApp || row.status !== 'skipped' || rank(row.status, row.reason) > 4) return undefined;
    const shared = entriesOfApp(row).filter(({ reason, mapping }) => (mapping?.reason ?? reason) === 'duplicate_package');
    return shared.flatMap(({ mapping }) => byId.get(mapping?.carriedBy ?? '') ?? []).find(carrier => carrier !== row && !carrier.thisApp);
  };
  const carrierOf = (row: ApplyAction) => {
    const carrier = namedBy(row);
    return carrier && !namedBy(carrier) ? carrier : undefined;
  };
  const carried = new Map<ApplyAction, ApplyAction[]>();
  for (const row of rows) {
    const carrier = carrierOf(row);
    if (carrier) carried.set(carrier, [...(carried.get(carrier) ?? []), row]);
  }
  if (carried.size === 0) return rows;
  return rows.filter(row => !carrierOf(row)).map(row => (carried.has(row) ? { ...row, entries: entriesOfApp(row), carried: carried.get(row) } : row));
}

/** The warnings without the one about an app that is there twice, when the list has its two packages in one row: nobody can leave one of them out there. */
export const warningsApart = (warnings: CommandWarning[] | undefined, rows: readonly ApplyAction[]): CommandWarning[] | undefined =>
  warnings?.filter(({ code, driver, ref }) => code !== 'possible_duplicate' || !rows.map(entriesOfApp).some((entries) =>
    entries.some((entry) => entry.ref === ref && entry.driver === driver) && entries.some((entry) => entry.driver !== driver)));

/** The app of the setup that a choice belongs to: the one of the row, or one that comes with it. */
export const appOfSource = (row: ApplyAction, sourceId: string): ApplyAction =>
  [row, ...(row.carried ?? [])].find(app => entriesOfApp(app).some(({ mapping }) => mapping?.sourceId === sourceId)) ?? row;

/**
 * The row an event belongs to. A streamed event is keyed by the package ref of an entry that the plan acts on
 * and by the manifest id of another, and one entry's id can spell another's ref. An event rebuilt from a result is
 * keyed by the id and has its `ref` beside it, and the two name its entry also when ids repeat.
 */
export function rowFinder(rows: ApplyAction[]): (event: Pick<AppEvent, 'app' | 'driver' | 'ref'>) => ApplyAction | undefined {
  const rebuilt = new Map<string, ApplyAction>();
  const planned = new Map<string, ApplyAction>();
  const byId = new Map<string, ApplyAction>();
  const byRef = new Map<string, ApplyAction>();
  for (const row of rows) {
    for (const entry of entriesOf(row)) {
      // Several entries can have one id. An event under it belongs to one that the plan skips.
      if (!byId.has(entry.id) || entry.status === 'skipped') byId.set(entry.id, row);
      if (!entry.ref) continue;
      rebuilt.set(JSON.stringify([entry.id, entry.driver, entry.ref]), row);
      byRef.set(entry.ref, row);
      if (entry.status !== 'skipped') planned.set(JSON.stringify([entry.driver, entry.ref]), row);
    }
  }
  return ({ app, driver, ref }) => (ref ? rebuilt.get(JSON.stringify([app, driver, ref])) : undefined)
    ?? planned.get(JSON.stringify([driver, app])) ?? byId.get(app) ?? byRef.get(app);
}

const NOT_SKIPPED = new Set(['OK', 'To install']);

interface Match {
  entry: ApplyAction;
  row: ApplyAction;
}

/**
 * The row of each event, also when ids or refs repeat in the setup. An event rebuilt from a result belongs to the entry
 * with its id and its ref. Of the entries that another event can name, it gets one in the same state, then one that the
 * engine streams under this kind of key, then one of the same driver, then one that has no event yet.
 */
export function rowsOfEvents(events: AppEvent[], rows: ApplyAction[]): Map<AppEvent, ApplyAction> {
  const byKey = new Map<string, Match[]>();
  for (const row of rows) {
    for (const entry of entriesOf(row)) {
      for (const key of new Set([entry.id, entry.ref])) {
        if (typeof key === 'string') byKey.set(key, [...(byKey.get(key) ?? []), { entry, row }]);
      }
    }
  }
  const used = new Set<ApplyAction>();
  const found = new Map<AppEvent, ApplyAction>();
  for (const event of events) {
    const named = isAppEvent(event) ? byKey.get(event.app) : undefined;
    if (!named) continue;
    const skipped = event.statusKey ? event.statusKey === 'skipped' : !NOT_SKIPPED.has(event.action);
    const match = best(named, ({ entry }) =>
      (event.ref && entry.id === event.app && entry.ref === event.ref ? 16 : 0)
      + ((entry.status === 'skipped') === skipped ? 8 : 0)
      + ((skipped ? entry.id : entry.ref) === event.app ? 4 : 0)
      + (entry.driver === event.driver ? 2 : 0)
      + (used.has(entry) ? 0 : 1));
    used.add(match.entry);
    found.set(event, match.row);
  }
  return found;
}

function rowEvent(row: ApplyAction, events: AppEvent[], configModuleMap: Record<string, string>): AppEvent {
  const own = (event: AppEvent) => event.app === row.id || event.app === row.ref;
  const lead = best(events, event => rank(event.statusKey, event.reason) * 2 + (own(event) ? 1 : 0));
  const event: AppEvent = row.thisApp
    ? { ...lead, statusKey: 'present', action: 'OK', reason: undefined, secondary: THIS_APP_TEXT, title: undefined }
    : lead;
  const name = plainName(row.name, event.name) || undefined;
  const sources = entriesOf(row).flatMap(entry => {
    const source = sourceOf(entry);
    return source ? [{ label: labelOf(source), ref: source.ref }] : [];
  });
  const labels = [...new Set(sources.map(source => source.label))];
  if (labels.length < 2) return { ...event, name };

  const settingsRef = entriesOf(row).find(entry => entry.ref && Object.prototype.hasOwnProperty.call(configModuleMap, entry.ref))?.ref;
  return {
    ...event,
    name,
    ...(settingsRef ? { ref: settingsRef } : {}),
    secondary: [labels.join(', '), event.secondary].filter(Boolean).join(' \u00b7 '),
    title: [event.title, ...sources.map(source => `${source.label} \u00b7 ${oneLine(source.ref)}`)].filter(Boolean).join('\n'),
  };
}

/** One event per app row, where the first event of its entries was. Every other event is left as it is. */
export function joinAppEvents(
  events: AppEvent[],
  rows: ApplyAction[] | undefined,
  configModuleMap: Record<string, string> = {},
): AppEvent[] {
  if (!rows?.some(row => row.entries || row.thisApp)) return events;
  const find = rowFinder(rows);
  const owners = events.map(event => {
    const row = isAppEvent(event) ? find(event) : undefined;
    return row && (row.entries || row.thisApp) ? row : undefined;
  });
  const eventsOf = new Map<ApplyAction, AppEvent[]>();
  events.forEach((event, index) => {
    const row = owners[index];
    if (row) eventsOf.set(row, [...(eventsOf.get(row) ?? []), event]);
  });
  const done = new Set<ApplyAction>();
  return events.flatMap((event, index) => {
    const row = owners[index];
    if (!row) return [event];
    if (done.has(row)) return [];
    done.add(row);
    return [rowEvent(row, eventsOf.get(row)!, configModuleMap)];
  });
}

type VerifyItem = NonNullable<EndstateVerifyData['results']>[number];

/** The row that a check is about. Rows can share an id, so the ref and the driver decide between them. */
export function rowOfCheck(rows: ApplyAction[], { id, ref, driver }: VerifyItem): ApplyAction | undefined {
  const named: Match[] = rows.flatMap(row => entriesOf(row).filter(entry => entry.id === id).map(entry => ({ entry, row })));
  return named.length > 0
    ? best(named, ({ entry }) => (entry.ref === ref ? 2 : 0) + (entry.driver === driver ? 1 : 0)).row
    : undefined;
}

function verifyRank(item: VerifyItem): number {
  if (item.status === 'fail') return 4;
  if (item.status === 'pass') return 3;
  if (item.reason === 'backend_unavailable') return 2;
  return item.reason === 'duplicate_package' ? 0 : 1;
}

/**
 * A verify result with one check per app, and the counts to match. `rows` are those of the run being verified.
 * The engine skips the check of Endstate itself on Linux and macOS: it is left out, as no check was run.
 */
export function joinVerifyData(data: EndstateVerifyData, rows: ApplyAction[] | undefined): EndstateVerifyData {
  if (!data.results || !rows?.some(row => row.entries || row.thisApp)) return data;
  const summary = data.summary ? { ...data.summary } : undefined;
  const drop = (status: string) => {
    if (!summary) return;
    summary.total -= 1;
    if (status === 'pass') summary.pass -= 1;
    else if (status === 'fail') summary.fail -= 1;
    else if (status === 'skipped' && summary.skipped !== undefined) summary.skipped -= 1;
  };

  const checks = data.results.flatMap(item => {
    const row = item.type === 'app' ? rowOfCheck(rows, item) : undefined;
    if (row?.thisApp && item.status === 'skipped') {
      drop(item.status);
      return [];
    }
    return [{ row, item }];
  });
  const checksOf = new Map<ApplyAction, VerifyItem[]>();
  for (const { row, item } of checks) {
    if (row) checksOf.set(row, [...(checksOf.get(row) ?? []), item]);
  }

  const done = new Set<ApplyAction>();
  const results = checks.flatMap(({ row, item }) => {
    if (!row) return [item];
    if (done.has(row)) return [];
    done.add(row);
    const own = checksOf.get(row)!;
    const worst = best(own, verifyRank);
    for (const other of own) {
      if (other !== worst) drop(other.status);
    }
    return [{ ...worst, name: row.name ?? worst.name }];
  });
  return { ...data, results, ...(summary ? { summary } : {}) };
}
