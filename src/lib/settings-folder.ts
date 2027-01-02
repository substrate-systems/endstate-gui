/**
 * The settings of a save that do not come to this computer, as ordinary files in a folder of their own. The engine says
 * what they are with a dry run, and the person agrees before it writes one of them: nothing in that folder has a password.
 */
import type { EndstateEnvelope, StayingItem } from '../types';
import { isFields } from './answer-shape';
import type { EngineExecResult } from './engine-exec';
import { engineSentence } from './engine-sentence';
import { moduleName } from './module-names';
import { isListOf } from './restore-entries';
import { appModuleKey, joinPhrases } from './settings-kind';
import { staysList } from './settings-staying';
import type { SettingsRow } from './setup-settings';
import { plainName } from './setup-text';
import { engineRefusal, refusalText, type FailedAnswer } from './undo-refusal';

/** What Endstate knows of a login in the files of a program. */
export type LoginKnown = 'login_found' | 'can_hold_login' | 'nothing_known';

export interface SettingsProgram {
  /** Empty for what belongs to no app, such as Home Manager. */
  moduleId: string;
  displayName: string;
  files: number;
  values: number;
  login: LoginKnown | string;
  reasons: Array<{ reason: string; message: string }>;
}

interface NotWritten { moduleId: string; displayName: string; path: string; reason: string; message: string }

/** The data of `extract-settings`, as far as the app reads it. */
export interface ExtractSettingsData {
  /** Empty when there is nothing to write. */
  folder: string;
  programs: SettingsProgram[];
  /** What the save still brings here. */
  restorable: Array<{ moduleId: string; displayName: string }>;
  notWritten: NotWritten[];
  warnings?: Array<{ code: string; message: string }>;
}

/** `extract-settings` for one save. */
export type ExtractSettings = (out: string, also: readonly string[], dryRun: boolean) => Promise<EngineExecResult<EndstateEnvelope<ExtractSettingsData>>>;

const hasText = (row: Record<string, unknown>, ...names: string[]) => names.every((name) => typeof row[name] === 'string');
const isProgram = (row: unknown) => isFields(row) && hasText(row, 'moduleId', 'displayName', 'login') && typeof row.files === 'number' && typeof row.values === 'number'
  && isListOf(row.reasons, (reason: unknown) => isFields(reason) && hasText(reason, 'reason', 'message'));
const isNamed = (row: unknown) => isFields(row) && hasText(row, 'moduleId', 'displayName');

const NO_ANSWER = 'Endstate gave no answer that the app can read.';

/** An engine that refuses the folder speaks of its option, which nobody here typed. */
function whyNot(answer: FailedAnswer, folder: string): string {
  const error = answer.envelope?.error;
  if (error?.code === 'SAVE_OUTPUT_EXISTS') return 'Something with the name of the new folder came in its place. Try again.';
  if (error?.message.includes('--out')) return `Endstate can’t make the folder ${folder}.`;
  return refusalText(engineRefusal(answer));
}

async function ask(extract: ExtractSettings, folder: string, also: readonly string[], dryRun: boolean): Promise<{ data: ExtractSettingsData } | { failed: string; code?: string }> {
  let answer;
  try {
    answer = await extract(folder, also, dryRun);
  } catch (error) {
    return { failed: error instanceof Error ? error.message : NO_ANSWER };
  }
  if (!answer.success) return { failed: whyNot(answer, folder), code: answer.envelope?.error?.code };
  const data = answer.envelope.data as ExtractSettingsData | undefined;
  const isRead = !!data && typeof data.folder === 'string' && Array.isArray(data.programs) && data.programs.every(isProgram)
    && [data.restorable, data.notWritten].every((list) => Array.isArray(list) && list.every(isNamed));
  return isRead ? { data } : { failed: NO_ANSWER };
}

/** What would be in the folder, and which of the settings that the person left out are among it. */
export type SettingsFound = { failed: string } | { failed?: undefined; data: ExtractSettingsData; also: readonly string[] };

/** `leftOut`: settings that could come, and that the setup did not bring. */
export async function findSettings(extract: ExtractSettings, folder: string, leftOut: readonly string[]): Promise<SettingsFound> {
  const first = await ask(extract, folder, leftOut, true);
  if ('data' in first) return { data: first.data, also: leftOut };
  // The engine refuses a name of which the save has nothing. Without the names it says of which it has something.
  if (leftOut.length === 0 || first.code !== 'MANIFEST_VALIDATION_ERROR') return first;
  const rest = await ask(extract, folder, [], true);
  if (!('data' in rest)) return rest;
  const keys = new Set(leftOut.map(appModuleKey));
  const also = rest.data.restorable.map(({ moduleId }) => moduleId).filter((id) => id && keys.has(appModuleKey(id)));
  const all = also.length > 0 ? await ask(extract, folder, also, true) : rest;
  return 'data' in all ? { data: all.data, also } : { data: rest.data, also: [] };
}

export type SettingsWritten = { failed: string } | { failed?: undefined; data: ExtractSettingsData };

/** Writes the folder. It changes nothing else. */
export async function writeSettings(extract: ExtractSettings, folder: string, also: readonly string[]): Promise<SettingsWritten> {
  return ask(extract, folder, also, false);
}

const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
/** "3 files and 2 single settings". */
export const amountOf = (programs: ReadonlyArray<Pick<SettingsProgram, 'files' | 'values'>>): string => {
  const sum = (key: 'files' | 'values') => programs.reduce((all, program) => all + program[key], 0);
  return joinPhrases([sum('files') > 0 && counted(sum('files'), 'file'), sum('values') > 0 && counted(sum('values'), 'single setting')].filter((part) => typeof part === 'string'));
};

const LEFT_OUT = 'This setup left them out. To bring them back, set up again and choose them.';

const nameOf = ({ moduleId, displayName }: { moduleId: string; displayName: string }): string => plainName(displayName) || (moduleId ? moduleName(moduleId) : 'Other settings');

/** What a list of the settings that stay is made from. */
export interface StaysFacts {
  staying: readonly StayingItem[];
  /** Settings that nothing brings back here, although the engine has no reason of its own in `staying`. */
  cannot: ReadonlyArray<{ id: string; why: string }>;
  /** After a setup: settings that it did not bring although it could. */
  leftOut: readonly string[];
  /** Before a setup: what it can still bring. */
  coming: readonly string[];
}

/** The engine waits for a choice of the person, so these can still come. */
const isAsked = ({ preferences }: Pick<SettingsRow, 'preferences'>) => preferences.some(({ reason }) => reason === 'choose_playback_device');

type Rows = ReadonlyArray<Pick<SettingsRow, 'id' | 'works' | 'why' | 'preferences'>>;

/** `all`: what the look at the whole save said, before any choice. */
export function staysBefore(all: readonly StayingItem[] = [], rows: Rows): StaysFacts {
  return {
    staying: all, leftOut: [],
    cannot: rows.filter((row) => !row.works && !isAsked(row)).map(({ id, why = '' }) => ({ id, why })),
    coming: rows.filter((row) => row.works || isAsked(row)).map(({ id }) => id),
  };
}

/** `ran`: the settings that the run was about. `said`: what the run says of them, which is newer than the look. */
export function staysAfterRun(all: readonly StayingItem[] = [], rows: Rows, ran: readonly string[], said?: readonly StayingItem[]): StaysFacts {
  const { cannot, coming } = staysBefore(all, rows);
  const keys = new Set(ran.map(appModuleKey));
  const isRan = (id?: string) => !!id && keys.has(appModuleKey(id));
  return {
    cannot, coming: [], leftOut: coming.filter((id) => !isRan(id)),
    staying: said ? [...all.filter(({ moduleId }) => !isRan(moduleId)), ...said.filter(({ moduleId }) => isRan(moduleId))] : all,
  };
}

export interface StaysView {
  list: Array<{ name: string; says: string[] }>;
  /** How many of the list are entries of the setup itself, and no apps. */
  own: number;
  /** Apps whose settings the setup can still bring, and that the folder has too. */
  later: string[];
}

/** Every app of which settings stay in the save, once. The engine names more of them than a look at the setup does. */
export function saveStays({ staying, cannot, leftOut, coming }: StaysFacts, names: ReadonlyMap<string, string>, found?: ExtractSettingsData): StaysView {
  const named = new Map([...names].map(([id, name]) => [appModuleKey(id), name]));
  const keyOf = (moduleId: string, name: string) => (moduleId ? appModuleKey(moduleId) : `\0${name}`);
  const stayingKeys = new Set(staying.flatMap(({ moduleId }) => (moduleId ? [appModuleKey(moduleId)] : [])));
  const comes = new Set(coming.map(appModuleKey).filter((key) => !stayingKeys.has(key)));
  const rows = new Map<string, { name: string; says: string[] }>();
  const later = new Set<string>();
  const add = (key: string, name: string, ...says: string[]) => {
    const row = rows.get(key) ?? { name, says: [] };
    rows.set(key, { name: row.name, says: [...new Set([...row.says, ...says.filter(Boolean)])] });
  };
  for (const program of found?.programs ?? []) {
    const name = nameOf(program);
    const key = keyOf(program.moduleId, name);
    if (comes.has(key)) later.add(name);
    else add(key, name, amountOf([program]), ...program.reasons.map(({ reason, message }) => (reason === 'restored' ? LEFT_OUT : engineSentence(message))));
  }
  for (const left of found?.notWritten ?? []) {
    const name = nameOf(left);
    const key = keyOf(left.moduleId, name);
    if (!comes.has(key)) add(key, name, engineSentence(left.message));
  }
  // What the engine said of an app in its newer answer is enough.
  const told = new Set(rows.keys());
  const addOnce = (id: string, says: readonly string[]) => { const key = appModuleKey(id); if (!told.has(key)) add(key, named.get(key) ?? moduleName(id), ...says); };
  for (const key of stayingKeys) addOnce(key, staysList(staying.filter(({ moduleId }) => moduleId && appModuleKey(moduleId) === key), names)[0].says);
  for (const { id, why } of cannot) if (!stayingKeys.has(appModuleKey(id))) addOnce(id, [why]);
  for (const id of leftOut) addOnce(id, [LEFT_OUT]);
  const list = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  // The entries of the setup itself have a place and no app. With an answer, the engine has them under a name of its own.
  const own = found?.programs.some(({ moduleId }) => !moduleId) ? [] : staysList(staying.filter(({ moduleId }) => !moduleId), names);
  return { list: [...list, ...own], own: own.length, later: [...later] };
}

/** What a person has to know before the files are there without a password. */
export function privateFacts({ programs, notWritten }: ExtractSettingsData): { found: string[]; possible: string[]; unknown: string[]; passwords: number } {
  const named = (login: LoginKnown) => programs.filter((program) => program.login === login).map(nameOf);
  const [found, possible] = [named('login_found'), named('can_hold_login')];
  return {
    found, possible,
    // A word that this app does not know is no promise either.
    unknown: programs.filter(({ login }) => login !== 'login_found' && login !== 'can_hold_login').map(nameOf),
    passwords: notWritten.filter(({ reason }) => reason === 'can_hold_password').length,
  };
}
