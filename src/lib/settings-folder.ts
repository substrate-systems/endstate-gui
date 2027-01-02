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
  /** What the save still brings here. `waitsForProgram`: the setup has the program, and this computer does not. */
  restorable: Array<{ moduleId: string; displayName: string; waitsForProgram?: boolean }>;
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

/** What would be in the folder, and which settings have to be named for it. */
export type SettingsFound = { failed: string } | { failed?: undefined; data: ExtractSettingsData; also: readonly string[] };

/**
 * `wanted`: settings that the engine counts as ones that come, and whose program is not here. `tried`: settings that a run
 * was about and did not write. Those of them whose program the engine does not find here stay too.
 */
export async function findSettings(extract: ExtractSettings, folder: string, wanted: readonly string[], tried: readonly string[] = []): Promise<SettingsFound> {
  const found = await findNamed(extract, folder, wanted);
  if (found.failed !== undefined) return found;
  const keys = new Set(tried.map(appModuleKey));
  const waiting = found.data.restorable.filter(({ moduleId, waitsForProgram }) => waitsForProgram && moduleId && keys.has(appModuleKey(moduleId))).map(({ moduleId }) => moduleId);
  return waiting.length > 0 ? findNamed(extract, folder, [...found.also, ...waiting]) : found;
}

async function findNamed(extract: ExtractSettings, folder: string, wanted: readonly string[]): Promise<SettingsFound> {
  const first = await ask(extract, folder, wanted, true);
  if ('data' in first) return { data: first.data, also: wanted };
  // The engine refuses a name of which the save has nothing. Without the names it says of which it has something.
  if (wanted.length === 0 || first.code !== 'MANIFEST_VALIDATION_ERROR') return first;
  const rest = await ask(extract, folder, [], true);
  if (!('data' in rest)) return rest;
  const keys = new Set(wanted.map(appModuleKey));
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

const nameOf = ({ moduleId, displayName }: { moduleId: string; displayName: string }): string => plainName(displayName) || (moduleId ? moduleName(moduleId) : 'Other settings');

/** The reasons of settings that are in the answer only because the app named them. */
const ASKED_FOR = new Set(['restored', 'waits_for_program']);

/** What is known of the settings that stay before the engine gives the list. */
export interface StaysFacts {
  staying: readonly StayingItem[];
  /** The settings of a program that is not here, which the engine counts as ones that come, and why it is not here. */
  notHere: ReadonlyArray<{ id: string; why: string }>;
}

const NOT_INSTALLED = 'The app could not be installed.';
const GET_IT_YOURSELF = 'You have to get this app yourself, and it is not here yet.';
const NOT_FOUND_HERE = 'Endstate does not find this app on this computer.';
const WHY_NOT_HERE = new Map([['failed', NOT_INSTALLED], ['noyes', NOT_INSTALLED], ['self', GET_IT_YOURSELF]]);

/** `rows`: the apps of the setup. `came`: the run wrote settings of this module all the same. */
export function notHere(settings: ReadonlyArray<Pick<SettingsRow, 'id' | 'owners'>>, rows: ReadonlyArray<{ group: string; ids: readonly string[] }>, came: (id: string) => boolean = () => false): StaysFacts['notHere'] {
  return settings.flatMap(({ id, owners = [] }) => {
    const whys = owners.map((owner) => WHY_NOT_HERE.get(rows.find(({ ids }) => ids.includes(owner))?.group ?? ''));
    // Settings that two apps share come with the one that is here.
    return whys.length > 0 && whys.every(Boolean) && !came(id) ? [{ id, why: whys[0]! }] : [];
  });
}

/** `all`: what the look at the whole save said. `said`: what the run says of `ran`, which is newer. */
export function stayingAfter(all: readonly StayingItem[] = [], ran: readonly string[], said?: readonly StayingItem[]): readonly StayingItem[] {
  if (!said) return all;
  const keys = new Set(ran.map(appModuleKey));
  const isRan = ({ moduleId }: StayingItem) => !!moduleId && keys.has(appModuleKey(moduleId));
  return [...all.filter((item) => !isRan(item)), ...said.filter(isRan)];
}

export interface StaysView {
  list: Array<{ name: string; says: string[] }>;
  /** How many of the list belong to the setup itself, and to no app. */
  own: number;
}

/** Each program of which settings stay in the save, once. With an answer of the engine, the list is that answer and nothing else. */
export function saveStays({ staying, notHere: away }: StaysFacts, names: ReadonlyMap<string, string>, found?: ExtractSettingsData): StaysView {
  const whys = new Map(away.map(({ id, why }) => [appModuleKey(id), why]));
  const rows = new Map<string, { name: string; isOwn: boolean; says: string[] }>();
  const add = (moduleId: string, name: string, ...says: string[]) => {
    const key = moduleId ? appModuleKey(moduleId) : `\0${name}`;
    const row = rows.get(key) ?? { name, isOwn: !moduleId, says: [] };
    rows.set(key, { ...row, says: [...new Set([...row.says, ...says.filter(Boolean)])] });
  };
  if (found) {
    for (const program of found.programs) {
      // The engine was asked for these by name, so it has no reason of its own why they stay.
      add(program.moduleId, nameOf(program), amountOf([program]), ...program.reasons.map(({ reason, message }) => (ASKED_FOR.has(reason) ? whys.get(appModuleKey(program.moduleId)) ?? (reason === 'waits_for_program' ? NOT_FOUND_HERE : '') : engineSentence(message))));
    }
    for (const left of found.notWritten) add(left.moduleId, nameOf(left), engineSentence(left.message));
  } else {
    const named = new Map([...names].map(([id, name]) => [appModuleKey(id), name]));
    for (const { name, says, moduleId = '' } of staysList(staying, names)) add(moduleId, name, ...says);
    for (const { id, why } of away) add(id, named.get(appModuleKey(id)) ?? moduleName(id), why);
  }
  const list = [...rows.values()].sort((a, b) => Number(a.isOwn) - Number(b.isOwn) || a.name.localeCompare(b.name));
  return { list: list.map(({ name, says }) => ({ name, says })), own: list.filter(({ isOwn }) => isOwn).length };
}

/** The engine could not ask which programs are here, so its list can be too short. */
export const isUnchecked = ({ warnings }: ExtractSettingsData): boolean => !!warnings?.some(({ code }) => code === 'computer_not_checked');

const partsOfSetup = (count: number) => (count === 1 ? 'a part of this setup' : `${count} parts of this setup`);
/** “settings of 5 apps and a part of this setup”. `isOne`: the verb is singular. */
export function countedStays({ list, own }: StaysView): { what: string; isOne: boolean } {
  const apps = list.length - own;
  return { what: [apps > 0 && `settings of ${counted(apps, 'app')}`, own > 0 && partsOfSetup(own)].filter(Boolean).join(' and '), isOne: apps === 0 && own === 1 };
}

/** What is in a save and did not come to this computer, also of a program that is not here yet. Undefined when nobody can know, as for a save with a password. */
export async function lookForOnlyCopy(extract: ExtractSettings, folder: string): Promise<StaysView | undefined> {
  const found = await findSettings(extract, folder, []);
  if (found.failed !== undefined || isUnchecked(found.data)) return undefined;
  const waiting = found.data.restorable.filter(({ waitsForProgram }) => waitsForProgram).map((one) => ({ ...one, files: 0, values: 0, login: 'nothing_known', reasons: [] }));
  return saveStays({ staying: [], notHere: [] }, new Map(), { ...found.data, programs: [...found.data.programs, ...waiting] });
}

// The sentences of the question before a save is deleted.
export const LOOKS_FOR_ONLY_COPY = 'Endstate is looking whether this save has settings that did not come to this computer.';
export const CAN_BE_ONLY_COPY = 'Endstate cannot see whether it has settings that did not come to this computer. It can be their only copy.';
export function onlyCopyText(view: StaysView | undefined): string {
  if (!view) return CAN_BE_ONLY_COPY;
  const { what, isOne } = countedStays(view);
  return what && `${what.charAt(0).toUpperCase()}${what.slice(1)} in it did not come to this computer. This save can be ${isOne ? 'its' : 'their'} only copy.`;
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
