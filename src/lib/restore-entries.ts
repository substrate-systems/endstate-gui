/** What a setup does besides the settings of an app: the rows of the engine's list that belong to no module, and its checks on a network. */
import { runEndstateOnce } from './engine-exec';
import { EngineEnvelopeError } from './engine-envelope-error';
import type { AppSettings } from '@/settings';
import type { ApplyAction, CommandWarning, DestinationMapping, EndstateApplyData, EndstateEnvelope, EndstatePlanData, MappingFacts, RestoreEntryRow, SaveUnread, StayingItem } from '@/types';
import { isFields } from './answer-shape';
import type { HostOs } from './host-os';
import { appModuleKey } from './settings-kind';
import { labelled, oneLine, plainName, quotedName } from './setup-text';

const SECRETS_NOT_PLACED = 'home_manager_secrets_not_placed';

/** What `plan` says of a setup, and an answer to a look only when the engine says so of itself. */
export interface SetupPlan {
  /** The places on a network that the engine's check after the setup looks at. */
  networkPaths: string[];
  /** Tells whether the engine reads the same setup file later. */
  manifestHash: string;
  /** What no run of the setup can bring. The answer to a look has it only for the lists that name it. */
  cannotCome: CommandWarning[];
  /** What of the settings no run writes on this computer. The answer to a look has it only for the lists that name it. Absent from an engine that does not say it. */
  staying?: StayingItem[];
  /** What the capture of the save could not read. */
  unread?: SaveUnread;
}

const isText = (value: unknown): boolean => value === undefined || typeof value === 'string';

/** The engine's row has a type, and every place in it is a text. */
function isRow(value: unknown): value is RestoreEntryRow {
  const row = value as Partial<RestoreEntryRow> | null | undefined;
  return !!row && typeof row.type === 'string'
    && [row.target, row.otherTarget, row.source, row.sourceLeadsTo, row.pattern, row.data, row.module, row.claimedModule].every(isText);
}

const hasReadableLoss = (facts: MappingFacts | undefined): boolean => facts?.lose == null || typeof facts.lose === 'string';

function isMapping(mapping: DestinationMapping | undefined): boolean {
  return mapping == null || (typeof mapping === 'object'
    && [mapping.sourceId, mapping.alternative, mapping.note].every(value => value === null || isText(value))
    && hasReadableLoss(mapping.facts)
    && (mapping.suggestions == null || (Array.isArray(mapping.suggestions) && mapping.suggestions.every(suggestion =>
      typeof suggestion?.id === 'string' && hasReadableLoss(suggestion.facts)))));
}

const isAction = (value: unknown): boolean => {
  const row = value as Partial<ApplyAction> | null | undefined;
  return typeof row?.id === 'string' && isMapping(row.mapping);
};

/** An answer in a shape that the app cannot read is an error: its rows would not be on screen, and still run. */
function check(isReadable: () => boolean): void {
  if (!isReadable()) throw new Error('The engine gave an answer that this app cannot read. Update the app, then try again.');
}

const isStaying = (value: unknown): boolean => {
  const { moduleId, path, reason, message } = (value ?? {}) as Partial<StayingItem>;
  return isText(moduleId) && [path, reason, message].every(text => typeof text === 'string');
};

/** What the engine says of a setup, in the answer to `plan` or to a look. */
export function setupPlanOf(data: Pick<EndstatePlanData, 'networkPaths' | 'manifest' | 'staying' | 'unread' | 'warnings'>): SetupPlan {
  const { networkPaths = [], manifest, staying, unread, warnings = [] } = data;
  check(() => typeof manifest?.hash === 'string' && Array.isArray(networkPaths) && networkPaths.every(path => typeof path === 'string') && isListOf(staying, isStaying));
  return { networkPaths, manifestHash: manifest!.hash!, cannotCome: warnings.filter(({ code }) => code === SECRETS_NOT_PLACED), ...(staying && { staying }), ...(unread && { unread }) };
}

export const isListOf = (rows: unknown, isRight: (row: unknown) => boolean): boolean => rows === undefined || (Array.isArray(rows) && rows.every(isRight));
const isAnswered = (row: unknown): boolean => typeof (row as { selected?: unknown } | null)?.selected === 'boolean';

/** The answer of a look, which has every row of the setup and says of each whether the run has it. A setup without apps has an empty list. */
export function checkPreview(data: EndstateApplyData | undefined): asserts data is EndstateApplyData & { actions: ApplyAction[] } {
  check(() => !!data && Array.isArray(data.actions) && data.actions.every(isAction)
    && [data.actions, data.restoreEntries, data.configResolutions, data.settings].every(rows => isListOf(rows, isAnswered)) && isListOf(data.restoreEntries, isRow)
    && isListOf(data.warnings ?? undefined, row => typeof (row as CommandWarning | null)?.code === 'string'));
}

/** Some terminal answers carry no actions, but any that do must have readable rows. */
export function checkApplyActions(actions: readonly ApplyAction[]): void {
  check(() => Array.isArray(actions) && actions.every(isAction));
}

/** Asks the engine what a setup does. It runs nothing of the setup. */
export async function readSetupPlan(settings: AppSettings, profilePath: string, choicesPath?: string | null): Promise<SetupPlan> {
  const result = await runEndstateOnce<EndstateEnvelope<EndstatePlanData>>(settings, 'plan', [
    '--profile', profilePath, ...(choicesPath ? ['--choices', choicesPath] : []),
  ]);
  const envelope = result.envelope;
  if (envelope?.success && envelope.data) {
    return setupPlanOf(envelope.data);
  }
  if (envelope?.error) throw new EngineEnvelopeError(envelope.error);
  throw new Error(result.success ? 'Preview result unavailable' : result.error.message);
}

/** The names that the catalogue has for the settings in a file, by module key. For a module that it does not know it says the ID, which is no name. Without an answer there are none, and nothing depends on them. */
export async function readCatalogueNames(settings: AppSettings, profilePath: string, system: HostOs): Promise<Record<string, string>> {
  const { envelope } = await runEndstateOnce<EndstateEnvelope<EndstatePlanData>>(settings, 'plan', ['--profile', profilePath, '--target', system]);
  const modules: unknown = envelope?.success ? envelope.data?.modules : undefined;
  return !Array.isArray(modules) ? {} : Object.fromEntries(modules.flatMap((row: unknown) => (
    isFields(row) && typeof row.moduleId === 'string' && typeof row.displayName === 'string' && row.displayName !== row.moduleId && !row.moduleId.endsWith(`.${row.displayName}`) && plainName(row.displayName) ? [[appModuleKey(row.moduleId), row.displayName]] : [])));
}

/** The types that write a file. The place of such a row says it all, and a row of a type that is not here names its type. */
// nosemgrep: ep-word-set-hint-js -- the types of a restore entry in the contract
const FILE_WRITES = new Set(['copy', 'append', 'merge-json', 'merge-ini', 'home-manager-file']);

/** The types that write something else, for which `entryText` has words. */
// nosemgrep: ep-word-set-hint-js -- the types of a restore entry in the contract
const OTHER_WRITES = new Set(['home-manager', 'config-set', 'delete-glob', 'registry-set', 'registry-import']);

/** Two slashes start the name of a computer. Of the longer Windows forms only one with a drive names this one. The engine counts the same way. */
function isShare(place = ''): boolean {
  const path = place.replace(/\//g, '\\').replace(/^\\\?\?\\/, '\\\\?\\');
  return path.startsWith('\\\\') && !/^\\\\[?.]\\.:/.test(path);
}

/** Following the path leaves the folder that it starts in. */
function climbsOut(path: string): boolean {
  let depth = 0;
  return path.split(/[\\/]/).some(part => {
    if (part === '..') depth -= 1;
    else if (part && part !== '.') depth += 1;
    return depth < 0;
  });
}

/** The path starts at a disk, in the home folder or at a variable, or it leaves the setup's folder. */
const isOutside = (path: string): boolean => /^[\\/~]|^[a-z]:|%[^%\\/]+%|\$\{?\w/i.test(path) || climbsOut(path);

/** Where a file of the setup is copied from, when that is not the setup itself. A row without files has none. */
function copiesFrom({ type, source: written, sourceLeadsTo }: RestoreEntryRow): string | undefined {
  const source = sourceLeadsTo ?? written;
  return type !== 'home-manager' && source && isOutside(source) ? source : undefined;
}

/**
 * What a Home Manager row says of the code behind it. With a source, the setup names program code, wherever that lies,
 * and that code runs when the part is set up: a run can leave the part out. Without one, Home Manager works from what
 * else the setup holds, and Endstate looks for no commands in that.
 */
function homeManagerNote(source = ''): string {
  return source
    ? 'Setting this part up runs program code that this setup names'
    : 'This part is for Home Manager. Endstate does not check whether it runs commands as you.';
}

/** What the row says when Undo does not bring back what was there. Home Manager moves a file away itself, and no undo knows of it. */
function undoNote({ type }: RestoreEntryRow): string | undefined {
  if (type === 'home-manager') return 'Replaces your current Home Manager setup, and Undo does not bring it back';
  if (type === 'home-manager-file') return 'Undo does not bring back the file that was there';
  return FILE_WRITES.has(type) || OTHER_WRITES.has(type) ? undefined : 'Undo may not bring back what was there';
}

/** The row says that Undo does not bring back what was there, so no sentence beside it can promise that. */
export const staysAfterUndo = (row: RestoreEntryRow): boolean => !!undoNote(row);

/** The rows that belong to no module, also those of a type that this app does not know. First those that Undo does not bring back. A saved set always belongs to its settings. */
export function ownEntries(rows: readonly RestoreEntryRow[] | undefined): RestoreEntryRow[] {
  const own = (rows ?? []).filter(row => !row.module && row.type !== 'config-set');
  return [...own.filter(staysAfterUndo), ...own.filter(row => !staysAfterUndo(row))];
}

/** The apps that the setup names for these files, as it calls them. Endstate does not know that they are theirs. */
export function claimedApps(rows: readonly RestoreEntryRow[]): string[] {
  return [...new Set(rows.flatMap(({ claimedModule }) => quotedName(appModuleKey(claimedModule ?? '')) || []))].sort((a, b) => a.localeCompare(b));
}

/** "the app that the setup calls “notes”". */
export const claimedPhrase = (names: readonly string[]): string =>
  `the ${names.length === 1 ? 'app' : 'apps'} that the setup calls ${names.length > 2 ? `${names[0]} and ${names.length - 1} others` : names.join(' and ')}`;

/** How many rows there are, counted as the settings of an app are. A folder, a Windows setting or a file from elsewhere is no file of the setup. */
export function countOfEntries(rows: readonly RestoreEntryRow[]): string {
  const noun = rows.every(row => FILE_WRITES.has(row.type) && !row.folder && !copiesFrom(row)) ? 'file' : 'item';
  return `${rows.length} ${noun}${rows.length === 1 ? '' : 's'}`;
}

/** A place for the screen, in full: the folder of a long one says where it is. The setup wrote it. */
export const placeText = (text: string | null | undefined): string => oneLine(text) || 'Unknown place';

export interface EntryText {
  place: string;
  notes: string[];
}

/** A row for the screen: where it writes, and what else to know. The setup wrote the names in it. */
export function entryText(row: RestoreEntryRow): EntryText {
  const notes: string[] = [];
  const source = row.sourceLeadsTo ?? row.source;
  let where = row.target;
  const app = claimedApps([row]);
  if (app.length > 0) notes.push(`For ${claimedPhrase(app)}`);
  if (row.folder && row.target) notes.push('The whole folder');
  if (row.type === 'home-manager') {
    where = source ? `Home Manager: ${source}` : 'Home Manager';
    notes.push(homeManagerNote(source));
  } else if (row.type === 'delete-glob') {
    notes.push(labelled('Deletes files', row.pattern, 'unknown'));
  } else if (row.type === 'registry-set') {
    notes.push(labelled('Windows setting, new value', row.data, 'empty'));
  } else if (row.type === 'registry-import') {
    notes.push('Windows settings from a file. This list does not name them.');
  } else if (!FILE_WRITES.has(row.type)) {
    notes.push(labelled('Type', row.type, 'unknown'));
  }
  const from = copiesFrom(row);
  if (from) notes.push(labelled('Copies from outside this setup', from));
  if ([source, row.target, row.otherTarget].some(isShare)) notes.push('Contacts another computer');
  const undo = undoNote(row);
  if (undo) notes.push(undo);
  if (row.otherTarget) notes.push(labelled('Or', row.otherTarget));
  return { place: placeText(where || source), notes };
}
