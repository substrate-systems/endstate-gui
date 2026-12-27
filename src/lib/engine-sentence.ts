/**
 * The sentence that the engine sends with a code. A code of the engine can have no words of this app, or stand for more
 * than one cause. Then its sentence is what a person reads: a true sentence never gives way to one that says less.
 */
import type { CommandWarning, PortableSettingResult } from '@/types';
import { sourceName } from './manage-names';
import { moduleName } from './module-names';
import { appModuleKey } from './settings-kind';
import { oneLine, plainSentences, quotedName, withoutCode } from './setup-text';

/** The engine sent a code that this app has no words for, and no sentence with it. */
export const NO_REASON = 'Endstate gave no reason.';

/** The engine writes for the command line too. Here a person chooses on the row, so the clause that sends them to a choices file goes. */
export function forScreen(text: string): string {
  return oneLine(text)
    .replace(/[:;]\s[^.:;]*\bchoices file\b[^.]*/gi, '')
    .replace(/[^.]*\bchoices file\b[^.]*\.?/gi, '')
    .trim();
}

const START = String.raw`[a-zA-Z]:[\\/]|\\\\|~[\\/]|\.{1,2}[\\/]|/|%\w+%[\\/]|HK(?:CU|LM|EY_\w+)\\`;
const IN_QUOTES = new RegExp(String.raw`(["'“])((?:${START})[^"'“”]*)(["'”])`, 'g');
/** A space belongs to the path when a part of a folder follows it, and not before the next word of a sentence. */
const BARE = new RegExp(String.raw`(?<![\w:/\\.~%"'“\`-])((?:${START})[^\s:;,"'“”\`()]+(?: +[^\s:;,"'“”\`()\\/]+[\\/][^\s:;,"'“”\`()]*)*)`, 'g');
const OF_ENDSTATE = /[\\/](?:te?mp|\.?endstate[^\\/]*)[\\/]/i;
/** A place that Endstate made for itself, or a key of the registry. It says nothing to a person, so only its last part stands: the name of the file or of the value. */
const isInner = (place: string): boolean => OF_ENDSTATE.test(place) || /^HK(?:CU|LM|EY_)/.test(place);
/** Any other place stands in full, because the person may have to go there. */
const shownPlace = (place: string): string => (isInner(place) ? place.replace(/[\\/.]+$/, '').split(/[\\/]/).pop() || place : place);

/** Without the places that only Endstate knows. A command to copy stays whole. */
const withoutPlaces = (text: string): string => text.split(/(`[^`]*`)/).map((part) => (part.startsWith('`') ? part : part
  .replace(IN_QUOTES, (_match, open: string, place: string, close: string) => `${open}${shownPlace(place)}${close}`)
  .replace(BARE, (place) => {
    const [, bare, stop] = place.match(/^(.*?)([.!?]*)$/)!;
    return `${shownPlace(bare)}${stop}`;
  }))).join('');

/** What the engine says of Chocolatey is about the command that ran. A person reads of this computer, and what comes first. */
const withoutTheRun = (text: string): string => text.replace(/\bChocolatey is unavailable(?:;| and) [^.]+/, notSetUp('Chocolatey').slice(0, -1));
/** The engine never uses this package manager on such a computer. */
export const NOT_FOR_HERE = /\b([\w-]+) driver unavailable on this host\b/;
const withoutDrivers = (text: string): string => text.replace(NOT_FOR_HERE, (_match, driver: string) => `Endstate cannot get apps from ${sourceName(driver)} on this computer`);
/** A package manager is not here. */
export const notSetUp = (manager: string): string => `${manager} is not set up on this computer. Its apps need that first.`;

/** Settings by the name of their app, and not by the ID of their module. */
const withoutModules = (text: string): string => text
  .replace(/ \(module [\w.-]+\)/g, '')
  // nosemgrep: ep-word-search-js -- the prefixes of module IDs, not words of a text
  .replace(/(^|[^\w.\\/-])((?:apps|desktop|windows-settings)\.[a-z0-9][\w-]*)(?![\w-]|\.\w)/g, (_match, lead: string, id: string) => `${lead}${quotedName(moduleName(id))}`);

const cleaned = (message: string | null | undefined): string => withoutTheRun(withoutDrivers(withoutPlaces(withoutModules(forScreen(withoutCode(message))))));

/** What the engine says to a person: without a code, an ID of settings, a place of Endstate itself, and the sentences for a terminal. Empty when nothing is left. */
export const personSentences = (message: string | null | undefined): string => plainSentences(cleaned(message));

/** The sentence of the engine for a code that this app has no words for. One that is for a terminal alone still says more than nothing. */
export const engineSentence = (message: string | null | undefined): string => personSentences(message) || cleaned(message) || NO_REASON;

/**
 * The codes that the engine uses for more than one cause, so that only its sentence knows which. A code is here only when
 * that sentence says more than the words of this app. Behind each stand the sentences that do not: there the words of
 * this app stand. `src/lib/engine-codes.test.ts` notices a code that gets a second sentence.
 */
const SEVERAL_CAUSES = new Map<string, readonly string[]>(Object.entries({
  filtered: [],
  not_restored: [],
  earlier_settings_left_out: [],
  earlier_settings_unchecked: [],
  historical_settings_omitted: [],
  restore_failed: [],
  build_failed: [],
  file_conflict: [],
  install_failed: ['Home-manager configuration activation failed'],
  config_content_unchecked: ['No captured file requires a content check'],
  config_read_failed: [],
  desktop_change_refused: [],
  network_path_not_checked: [],
  not_checked: [],
  setting_conflict: [],
  setting_owner_unavailable: [],
  setting_unavailable: [],
  setting_unreadable: [],
  settings_strategy_unavailable: ['The declared settings writer is unavailable for this config set'],
  missing: ['Missing - not installed', 'Missing after apply', 'The native package is not installed'],
  config_drift: ['Target configuration differs from captured desired content'],
  config_set_missing: ['This version of Endstate does not know these settings, so it does not restore them'],
  home_files_would_be_removed: ['Activating only the selected settings would remove files of the active Home Manager configuration'],
  input_provenance_unavailable: ['The native runtime entry has no portable immutable source', 'The installed native runtime entry has no portable immutable source'],
  payload_integrity_failed: ['The captured settings payload failed integrity verification'],
  recovery_required: ['A previous config restore requires recovery before new changes can begin', 'Configuration restore recovery is required'],
  staging_validation_failed: ['The staged settings failed validation before target changes began'],
  target_detection_failed: ['Target detection failed, so compatibility could not be determined'],
  unknown_generation: ['The target version does not match a known configuration generation'],
}));
export const hasSeveralCauses = (code: string): boolean => SEVERAL_CAUSES.has(code);
export const SAYS_ONLY_THE_CODE: readonly string[] = [...SEVERAL_CAUSES.values()].flat();

/** What the engine says of the cause, for a code with several. Undefined when the words of this app say as much. */
export function causeSaid(code: string | null | undefined, message: string | null | undefined): string | undefined {
  const general = SEVERAL_CAUSES.get(code ?? '');
  if (!general) return undefined;
  const said = personSentences(message);
  return said && said !== code && !general.includes(said.replace(/\.$/, '')) ? said : undefined;
}

/**
 * The engine has no sentence on the row of a preference: it warns once for each app, with the code of the row. That
 * sentence is the one of the row too, unless the words that the app `knows` for the code are enough.
 */
export function withSentences<T extends PortableSettingResult>(settings: readonly T[], warnings: readonly CommandWarning[] | undefined, knows: (code: string) => boolean): T[] {
  return settings.map((item) => {
    if (!item.reason || item.message || knows(item.reason)) return item;
    const said = warnings?.filter(({ code, moduleId }) => code === item.reason && !!moduleId && appModuleKey(moduleId) === appModuleKey(item.moduleId)).map(({ message }) => message) ?? [];
    return said.length > 0 ? { ...item, message: [...new Set(said)].join(' ') } : item;
  });
}
