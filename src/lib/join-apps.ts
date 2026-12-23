/**
 * One row and one count per app.
 *
 * A capture can list one app once for each source it came from: winget and the Microsoft Store, or winget and
 * Chocolatey. The engine keeps one action per manifest entry; the functions here join those entries for display.
 * They also answer for the one app that the desktop app knows about without the engine: itself.
 */

import type { ApplyAction, EndstateVerifyData } from '@/types';
import type { AppEvent } from './apply-utils';
import { oneLine, plainName } from './setup-text';
import { splitPackageIdentity } from './source-inventory';

/** Endstate's own catalogue module. The engine never reports the app present on Linux or macOS (cli-json-contract.md). */
const THIS_APP_MODULE = 'apps.endstate';
export const THIS_APP_TEXT = 'You are using it now.';

export interface JoinContext {
  configModuleMap?: Record<string, string>;
  packageModuleMap?: Record<string, string[]>;
  /** Rows that the engine added for settings alone. They are not apps and join nothing. */
  synthesizedAppIds?: Iterable<string>;
  /** Linux or macOS, where an Endstate entry is this running app. */
  runningOnUnix?: boolean;
}

/** The manifest entries behind a row. */
export function entriesOf(row: ApplyAction): ApplyAction[] {
  return row.entries ?? [row];
}

export function allEntries(rows: ApplyAction[] | undefined): ApplyAction[] | undefined {
  return rows?.flatMap(entriesOf);
}

export function rowOfEntry(rows: readonly ApplyAction[] | undefined, id: string): ApplyAction | undefined {
  return rows?.find(row => entriesOf(row).some(entry => entry.id === id));
}

interface Source {
  manager: string;
  ref: string;
}

/** The winget source takes these as Microsoft Store products (engine `packagesource`). */
const STORE_ID = /^(9|XP)[A-Z0-9]{10,}$/;
const SOURCE_SYSTEMS = new Set(['linux', 'darwin', 'windows']);
const SOURCE_LABELS: Record<string, string> = { winget: 'winget', msstore: 'Microsoft Store', chocolatey: 'Chocolatey' };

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

function moduleOf(entry: ApplyAction, source: Source | null, context: JoinContext): string | undefined {
  if (entry.mapping?.moduleId) return entry.mapping.moduleId;
  if (!source) return undefined;
  const winget = source.manager === 'winget' || source.manager === 'msstore';
  const key = winget ? `winget:${source.ref}`
    : source.manager === 'chocolatey' ? `chocolatey:${source.ref.toLowerCase()}` : null;
  const owners = key ? context.packageModuleMap?.[key] : undefined;
  if (owners) return owners.length === 1 ? owners[0] : undefined;
  return winget ? context.configModuleMap?.[source.ref] : undefined;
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
  const self = runningOnUnix && members.some(member => member.module === THIS_APP_MODULE);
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
  const apart = new Set(context.synthesizedAppIds);
  const members = actions.map(entry => {
    const source = apart.has(entry.id) ? null : sourceOf(entry);
    const module = apart.has(entry.id) ? undefined : moduleOf(entry, source, context);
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
  return [...groups.values()].map(group => rowFor(group, !!context.runningOnUnix));
}

/** Restore rows and phase headers are not apps. */
function isAppEvent(event: AppEvent): boolean {
  return (!event.kind || event.kind === 'app') && !event.app.startsWith('\u2500\u2500') && !event.app.startsWith('copy:');
}

/**
 * The row an event belongs to. A streamed event is keyed by the package ref of an entry that the plan acts on
 * and by the manifest id of another, and one entry's id can spell another's ref.
 */
export function rowFinder(rows: ApplyAction[]): (key: string, driver: string | undefined) => ApplyAction | undefined {
  const planned = new Map<string, ApplyAction>();
  const byId = new Map<string, ApplyAction>();
  const byRef = new Map<string, ApplyAction>();
  for (const row of rows) {
    for (const entry of entriesOf(row)) {
      byId.set(entry.id, row);
      if (!entry.ref) continue;
      byRef.set(entry.ref, row);
      if (entry.status !== 'skipped') planned.set(JSON.stringify([entry.driver, entry.ref]), row);
    }
  }
  return (key, driver) => planned.get(JSON.stringify([driver, key])) ?? byId.get(key) ?? byRef.get(key);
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
    return source ? [{ label: SOURCE_LABELS[source.manager] ?? source.manager, ref: source.ref }] : [];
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
    const row = isAppEvent(event) ? find(event.app, event.driver) : undefined;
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
    const row = item.type === 'app' ? rowOfEntry(rows, item.id) : undefined;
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
