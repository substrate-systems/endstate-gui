/**
 * What is KNOWN to be in a save, in words. A person wipes the computer on the word of the Save screen, so
 * its tiles, its card, its counts and its receipt all come from here, and every word here comes from the
 * table of `save-choices.ts`. A thing that the table cannot place is named as not known.
 */

import type { CaptureWarning } from '@/types';
import { countAdditions, isExtension, kindsOf } from './additions';
import { keptOf, toName, wants, type Piece, type Table, type TableRow, type Thing } from './save-choices';
import { causeSaid, personSentences } from './engine-sentence';
import { knowsWarning, warningWords } from './engine-warnings';
import { folderOfSaves } from './save-name';
import { moduleName } from './module-names';
import { isAbout, labelsOf, unreadBy, type Look, type Reason, type SaveRowKind } from './save-model';
import { countSettingsPhrase, joinPhrases, NON_APP_SETTINGS_KINDS, SETTINGS_GROUP_COPY, settingsKind } from './settings-kind';
import { asLine, withoutCommands } from './setup-text';
import { packageCountPhrases, type SourceInventoryCounts } from './source-inventory';
import { sourceName } from './source-names';
import { ownEntry } from './own-entry';

/** What no save brings. The receipt says it before a person erases a computer. */
export const NOT_IN_A_SAVE = 'documents, photos, mail, browser bookmarks, browser passwords and app licences';
/** The end of a setup says it once more, because the old computer is often erased next. */
export const NOT_IN_ANY_SAVE = `Not in a save: ${NOT_IN_A_SAVE}. Copy them before you erase the old computer`;

export interface SavedTo {
  place: 'folder' | 'elsewhere' | 'cloud';
  /** The file itself. Absent when a browser chose its place, and online. */
  path?: string;
  /** The app knows that this path is on the own disk of this computer. */
  onThisDisk?: boolean;
}

/** A thing that is not in the file, or not all of it, with the reason in words. */
export interface Loss {
  key: string;
  name: string;
  why: string;
  /** It can work the next time. */
  broke?: boolean;
}

export interface Note {
  text: string;
  /** What the engine sent, for the technical details. */
  warning?: CaptureWarning;
  /** The app that it is about: its row, when the save has one, and its name. */
  key?: string;
  name?: string;
}

/** `none`: nothing is known to be there. `part`: some are in the file. `missing`: some are there, and none is in the file. */
export type SettingsState = 'none' | 'in' | 'part' | 'missing' | 'out';

/** The daily check with an upload makes a save of its own, and it knows no choice of this screen. The other daily save copies the settings of the last save. */
const WITHOUT_KEPT = 'A daily upload to your backup, when you have it on, makes its own save, which can still have them.';

export interface KnownRow extends TableRow {
  /** `gone`: the person wanted it, and the file does not have it. `lost`: settings that are there and cannot be saved. */
  state: 'in' | 'out' | 'gone' | 'lost';
  settings: SettingsState;
  /** What becomes of its settings, in a sentence for the card. */
  word: string;
  /** How much of them there is: in the file, or left out of it. Empty when the engine counts nothing. */
  amount: string;
  /** How many extensions of this editor are in the save. */
  extensions: number;
  /** The state in a few words, for the tile and the list. */
  note: string;
  /** Whether the person can leave it out or bring it back. */
  leavable: boolean;
  settingsLeavable: boolean;
  /** The person left out some of its settings, and not all. */
  isSome: boolean;
  /** The apps that have the same settings, or some of them, and what the switch for them does there. Null without one. */
  shared: string | null;
  /** What the engine says about its settings. */
  remarks: string[];
  /** Files of its settings that a save only keeps: the groups with a choice for them, what the engine says, and whether they are wanted. */
  kept: { modules: string[]; note: string; on: boolean } | null;
}

export interface SaveCounts {
  apps: number;
  /** Apps in the save that bring settings. */
  withSettings: number;
  settingsOnly: number;
  windows: number;
  desktop: number;
  other: number;
  leftOut: number;
}

export interface KnownSave {
  rows: KnownRow[];
  counts: SaveCounts;
  packages: SourceInventoryCounts;
  /** What to call each row and each thing that waits. */
  labels: ReadonlyMap<string, string>;
  /** What it holds, in a few words. Null when that is nothing. */
  contents: string | null;
  /** The rest of what it holds: "12 with settings", "3 system settings". */
  besides: string[];
  /** The most of it, for the line beside the name of the file. */
  inBox: string;
  /** Settings that are on this computer and not, or not all, in the file. */
  missing: Loss[];
  /** The number of `missing`, in words that fit each of them. */
  missingWords: string;
  /** Settings that are on this computer and not in the file, by a rule and not by a failure. */
  stays: Loss[];
  /** What the person wanted, and what the file does not have although the look had it. */
  gone: Loss[];
  /** Wanted, seen in an earlier look, and not in this one. After the save they are in `gone`. */
  lost: Loss[];
  /** What the person left out, and the file does not have. */
  leftOut: string[];
  /** What the person left out, and the file has. */
  stillIn: Loss[];
  /** Places where the engine could not look, in one sentence. */
  unreadWords: string | null;
  /** What is not known of this save, in a sentence each. */
  unsure: Note[];
  notes: Note[];
  /** What the engine found of a login in the file, or could not look through. It always stands on the page. */
  logins: Note[];
  /** The engine's own words about settings that it failed to save. */
  problems: readonly string[];
  /** Files of settings are in it, and the engine saves some of these as they are, with a login that the person typed into one. */
  holdsFiles: boolean;
  /** "extensions" or "tools", when the file names some. A name can be private. */
  addedKinds: readonly string[];
  title: string;
  /** The file has a tick. Settings that another try can bring have a row of their own below it. */
  whole: boolean;
  where: string | null;
}

// ── Warnings ─────────────────────────────────────────────────────────────

/** The engine left out an app that nobody named, because it is the same installation as one that the person left out. */
const SAME_APP = 'excluded_same_app_left_out';

/** Warnings about the save. Each of them is a note, in words of this app. */
const isNoted = (warning: CaptureWarning): boolean => unreadBy(warning) === null && knowsWarning(warning.code);

/** Something that was there is not in the file, and no list of the receipt has it. */
const UNREAD_APP = 'capture_app_unreadable';
/** A value that nobody set is no loss, and nothing follows from it. The engine has no code for this note, only the sentence. */
const isNoLoss = (text: string): boolean => / is not set on this PC, so restore leaves it unchanged\.?$/.test(text);
const PROBLEM = 'Endstate had a problem with some settings';
/** The save has less than it should, and no row of an app says it. */
export const isLack = ({ text, warning }: Note): boolean => text === PROBLEM || NOT_WHOLE.has(warning?.code ?? '');
/**
 * A note about a login that is in the file, or can be. For a login in the settings that it just saved, the engine has no
 * code, only the sentence "The saved settings of … have an address with a login in …".
 */
const isOfLogin = ({ text, warning }: Note): boolean =>
  warning?.code === 'earlier_settings_unchecked' || warning?.code === 'earlier_settings_kept' || /\baddress(?:es)? with a login\b/.test(text);
/** `found`: an address with a login is in the file. `earlier`: settings that Endstate does not save any more are. `unchecked`: nobody could look. */
export const loginKind = ({ text, warning }: Note): 'found' | 'earlier' | 'unchecked' =>
  warning?.code === 'earlier_settings_kept' ? 'earlier' : /\baddress(?:es)? with a login\b/.test(text) ? 'found' : 'unchecked';
const NOT_WHOLE = new Set([
  'historical_settings_omitted', 'earlier_settings_left_out', 'config_not_carried', 'additions_unread', 'additions_limit', UNREAD_APP, 'input_provenance_unavailable', 'home_manager_ownership_preserved', SAME_APP,
  'settings_not_saved', 'settings_path_unavailable', 'settings_path_unreadable', 'settings_path_unsafe', 'settings_content_unsupported', 'config_secret_scope_conflict',
]);

/** A warning that this version does not know can mean that something is missing. */
const unknownIn = (look: Look): CaptureWarning[] => look.warnings.filter((warning) => unreadBy(warning) === null && !knowsWarning(warning.code));
/** Nothing says that a look could not read a list. */
export const isSure = (look: Look): boolean => look.unread.length === 0 && unknownIn(look).length === 0;

// `code` is the engine's documented warning enum (cli-json-contract.md, "Command Warnings").
const textOf = (warning: CaptureWarning, name: string | undefined, isLeftOut = false): string => asLine(whatItSays(warning, name, isLeftOut));

function whatItSays(warning: CaptureWarning, name: string | undefined, isLeftOut: boolean): string {
  switch (warning.code) {
    case 'store_version_unpinned':
      return 'Affected Microsoft Store apps will restore to the latest available version rather than the exact captured version.';
    case 'excluded_settings_kept':
      return `${name ? `The settings of ${name}` : 'Settings of an app that you left out'} are in the file, because an app in it uses them too.`;
    case 'excluded_preferences_left_out':
      return `${name ? `Preferences of ${name}` : 'Some preferences'} are not in the file, because they belong to an app that you left out.`;
    case 'config_not_carried':
      // This is the person's own save, so the names in the sentence are theirs.
      return personSentences(warning.message) || 'Some settings of the earlier save are not in the file.';
    case 'optional_driver_unavailable':
      return `${sourceName(warning.driver ?? '') || 'A package manager'} is not on this computer.`;
    // These two are about what an earlier save has. The engine names the files, and they are for the details.
    case 'earlier_settings_kept':
      return `The save still has earlier settings of ${name ?? 'an app'} that Endstate does not save any more, for example because they can hold a login. Save this computer again to leave them out.`;
    case 'earlier_settings_unchecked':
      return `${causeSaid(warning.code, warning.message) ?? `The save has ${name ? `earlier settings of ${name}` : 'files'} that Endstate could not check for passwords and logins.`} Look at them before you give the save to anyone.`;
    case 'earlier_settings_not_found':
      return `Endstate found no settings of ${name ?? 'an app'} on this computer, so the save keeps the earlier ones.`;
    // Two names of one app, and what became of it. The option for a terminal is in a field of its own.
    case 'left_out_joined':
      return `${warningWords(warning)} To leave it out, save this computer again without it.`;
    // After a choice of the person it names an app that stays. Without one it is about an app that was not added.
    case 'uncertain_match':
      return `${warningWords(warning)}${isLeftOut ? ' If you do not want that one either, save this computer again without it.' : ''}`;
    default:
      return warningWords(warning, () => name);
  }
}

// ── One row ──────────────────────────────────────────────────────────────

const WAS_THERE = 'They were there when Endstate looked for your apps';
const wordsOf = (reasons: readonly Reason[]) => [...new Set(reasons.map((reason) => reason.word))].join('. ');
/** The files of a group are gone, and the reason of the engine is about a preference of it. */
const isGoneBeside = (why: readonly Reason[]) => why.some((reason) => reason.is === 'none') && why.some((reason) => reason.is === 'missing');
/** What is gone has no reason of the engine. Then the look before the file tells that it was there. */
const whyLost = (reasons: readonly Reason[], isGone: boolean): readonly Reason[] => (isGone || reasons.length === 0 ? [{ word: WAS_THERE, is: 'missing' }, ...reasons] : reasons);
const countOf = (count: number, one: string, many: string) => (count > 0 ? [`${count} ${count === 1 ? one : many}`] : []);

function amountOf(kind: SaveRowKind, pieces: readonly Piece[], filesOf: (piece: Piece) => number): string {
  const entry = kind === 'app' || kind === 'settings-only' ? { singular: 'file or folder', plural: 'files and folders' } : SETTINGS_GROUP_COPY[kind].entry;
  return [...countOf(pieces.reduce((total, piece) => total + filesOf(piece), 0), entry.singular, entry.plural), ...countOf(pieces.filter((piece) => piece.kind === 'preference').length, 'preference', 'preferences')].join(', ');
}

interface About {
  state: SettingsState;
  word: string;
  /** Some were in the look and are not in the file. */
  short?: boolean;
  stays?: boolean;
  broke?: boolean;
  /** Left out, and in the file all the same. */
  still?: boolean;
  unknown?: boolean;
}

/** It was in the look, and it is not in the file, or not all of it. */
const isShort = ({ had, held, files }: Piece) => had?.held === 'yes' && (held === 'no' || files < had.files);

/** What becomes of the settings that the person wants. Each reason is named, because an app can lose settings for more than one. */
function wantedSettings(its: readonly Piece[], look: Look, isFile: boolean): About {
  const held = its.filter((piece) => piece.held === 'yes');
  const short = isFile && its.some(isShort);
  const reasons = its.flatMap((piece) => piece.why);
  const lost = reasons.filter((reason) => reason.is === 'missing');
  const staying = reasons.filter((reason) => reason.is === 'stays');
  if (lost.length > 0 || short) {
    const why = wordsOf([...whyLost(lost, short && its.some((piece) => isShort(piece) && isGoneBeside(piece.why))), ...staying]);
    return { state: held.length > 0 ? 'part' : 'missing', word: asLine(held.length > 0 ? `Saved in part. ${why}` : why), short, broke: lost.some((reason) => reason.broke) };
  }
  if (its.some((piece) => piece.held === 'unknown')) return { state: held.length > 0 ? 'in' : 'none', word: held.length > 0 ? 'Not known if all of them are saved' : 'Not known', unknown: true };
  if (held.length === 0) return { state: 'none', word: asLine(wordsOf(staying)) || reasons[0]?.word || 'Not in this save', stays: staying.length > 0 };
  const byHand = held.map((piece) => (piece.kind === 'files' ? look.modules.get(piece.module!)?.byHand : undefined));
  const shared = held.every((piece) => piece.why.some((reason) => reason.is === 'with')) && held[0].why[0].word;
  const word = shared || (byHand.every((by) => by === 'all') ? 'Saved. You put them back by hand' : byHand.some(Boolean) ? 'Saved. You put a part back by hand' : 'Saved');
  return { state: 'in', word: asLine(staying.length > 0 ? `${word}. A part stays here: ${wordsOf(staying)}` : word), stays: staying.length > 0 };
}

/** The other apps in the save that bring one of these pieces. */
const usersOf = (row: TableRow, kept: readonly Piece[], rows: readonly TableRow[], labels: KnownSave['labels']): string[] =>
  rows.filter((other) => other !== row && other.there && kept.some((piece) => piece.by.includes(other.key) && wants(other, piece.module!))).map((other) => labels.get(other.key)!);

/** What becomes of the settings that the person left out, themselves or with their app. */
function leftOutSettings(row: TableRow, its: readonly Piece[], { rows, file }: Table, labels: KnownSave['labels']): About {
  const kept = its.filter((piece) => piece.held === 'yes');
  const unknown = its.some((piece) => piece.held === 'unknown');
  const amount = amountOf(row.kind, its.filter((piece) => piece.had?.held === 'yes'), (piece) => piece.had!.files);
  if (kept.length === 0) return { state: 'out', word: [row.on ? 'You left them out' : 'Left out', amount].filter(Boolean).join(', '), unknown };
  const users = usersOf(row, kept, rows, labels);
  if (users.length > 0) return { state: 'out', word: `${kept.length < its.filter((piece) => piece.had?.held === 'yes').length ? 'A part is saved' : 'Saved'} with ${joinPhrases(users)}`, unknown };
  const byAnother = kept.flatMap((piece) => piece.why).find((reason) => reason.is === 'with');
  return { state: 'out', word: byAnother?.word ?? (file ? 'You left them out, and the engine saved them' : 'You left them out'), still: true, unknown };
}

/** The apps that have settings in common with this one. There is one switch for these. */
function sharedWith(row: TableRow, rows: readonly TableRow[], { here }: Look, labels: KnownSave['labels']): string | null {
  const its = row.modules.filter((module) => here.has(module));
  const others = rows.filter((other) => other !== row && other.kind === 'app' && its.some((module) => other.modules.includes(module)));
  if (row.kind !== 'app' || others.length === 0) return null;
  const isAll = its.every((module) => others.some((other) => other.modules.includes(module)));
  return `${isAll ? 'Shared' : 'Some are shared'} with ${joinPhrases(others.map((other) => labels.get(other.key)!))}: the switch counts for ${others.length === 1 ? 'both' : 'all of them'}`;
}

function noteOf(kind: SaveRowKind, state: KnownRow['state'], { state: settings, still }: About, isSome: boolean): string {
  if (state === 'out') return 'Left out';
  if (state === 'gone') return 'Not in the file';
  if (kind !== 'app') return state === 'lost' ? 'Not saved' : settings === 'part' ? 'Saved in part' : '';
  if (settings === 'out' && still) return 'Settings saved with another app';
  return { none: '', in: isSome ? 'With some settings' : 'With settings', part: 'With some settings', missing: 'Settings missing', out: 'Without its settings' }[settings];
}

// ── The save ─────────────────────────────────────────────────────────────

/** Before the save, and after it with the table that `compare` gives and the place of the file. */
export function whatIsKnown(table: Table, to?: SavedTo): KnownSave {
  const { look, file } = table;
  const answer = file ?? look;
  const labels = labelsOf([...table.rows, ...table.away]);
  const missing: Loss[] = [];
  const stays: Loss[] = [];
  const stillIn: Loss[] = [];
  const leftOutNames: string[] = [];
  const unsure: Note[] = [
    ...unknownIn(answer).map((warning) => ({ text: asLine(`Not known if this save has everything. ${textOf(warning, undefined)}`), warning })),
    ...(answer.unplaced.length > 0 ? [{ text: `Not known if ${answer.unplaced.length === 1 ? 'this app is' : 'these apps are'} in the file: ${answer.unplaced.join(', ')}` }] : []),
  ];
  /** The settings that a list names, so that no note names them again. */
  const said = new Set<string>();

  const piecesOf = new Map<string, Piece[]>();
  for (const piece of table.pieces) for (const key of piece.by) piecesOf.set(key, [...(piecesOf.get(key) ?? []), piece]);

  // Before the save the engine was not told yet what stays out, so what belongs to an app that the person left out goes here.
  const additions = (answer.additions ?? []).filter(({ app }) => {
    const owners = app && !file ? table.rows.filter((row) => row.kind === 'app' && row.modules.includes(app)) : [];
    return owners.length === 0 || owners.some((row) => row.on);
  });
  const extensionsOf = (row: TableRow) => additions.filter((one) => isExtension(one) && !!one.app && row.modules.includes(one.app)).length;

  const byName = (a: { key: string }, b: { key: string }) => labels.get(a.key)!.localeCompare(labels.get(b.key)!, undefined, { sensitivity: 'base', numeric: true });
  const rows = [...table.rows].sort(byName).map((row): KnownRow => {
    const isApp = row.kind === 'app';
    const name = labels.get(row.key)!;
    const settingsName = isApp ? `Settings of ${name}` : name;
    const its = (piecesOf.get(row.key) ?? []).filter((piece) => piece.kind !== 'app');
    const had = its.some((piece) => piece.had?.held === 'yes');
    const rest = row.settingsOn ? its.filter((piece) => row.left.includes(piece.module!)) : [];
    const isSome = rest.some((piece) => look.here.has(piece.module!));
    const mine = its.filter((piece) => !rest.includes(piece));
    const about = row.settingsOn ? wantedSettings(mine, answer, !!file) : leftOutSettings(row, mine, table, labels);
    // The engine gives a preference of a group to one app, and the switch is for the group.
    const ofGroups = table.pieces.filter(({ module }) => module && row.modules.includes(module) && !row.left.includes(module));
    if (row.settingsOn && about.state === 'none' && !about.unknown && !about.stays) {
      const users = usersOf(row, ofGroups.filter(({ held }) => held === 'yes'), table.rows, labels);
      if (users.length > 0) Object.assign(about, { state: 'in', word: `Saved with ${joinPhrases(users)}` });
      else {
        // They are on this computer, and they left the save with the app that brings them.
        const theirs = ofGroups.filter((piece) => piece.had?.held === 'yes');
        const away = table.rows.filter((other) => other !== row && !other.on && theirs.some((piece) => piece.by.includes(other.key)));
        if (theirs.length > 0) about.word = away.length > 0 ? `Left out with ${joinPhrases(away.map((other) => labels.get(other.key)!))}` : 'Not in this save';
      }
    }
    const { word, short, still } = about;
    const inFile = isApp ? row.there : its.some((piece) => piece.held === 'yes');
    const tell = (list: Loss[], what: string, why: string, broke?: boolean) => {
      list.push({ key: row.key, name: what, why, broke });
      row.modules.forEach((module) => said.add(module));
    };

    let state: KnownRow['state'] = 'in';
    if (!row.on) {
      if (!file || !isApp || !row.there) {
        if (!(still && !isApp && file)) leftOutNames.push(name);
        state = still && !isApp && file ? 'in' : 'out';
        if (still && file) tell(stillIn, settingsName, word);
      } else tell(stillIn, name, 'You left it out, and the engine saved it');
    } else if (!inFile) {
      state = isApp || (file && had) ? 'gone' : 'lost';
      if (state === 'lost') tell(about.stays ? stays : missing, name, word, about.broke);
    } else if (!row.settingsOn) {
      if (still && file) tell(stillIn, settingsName, word);
      else if (!still && its.length > 0) leftOutNames.push(settingsName);
    } else {
      // The list of losses names a group that is short. Another group of the app can have a reason of its own.
      const other = short ? wantedSettings(mine.filter(({ module }) => !mine.some((piece) => piece.module === module && isShort(piece))), answer, true) : about;
      if (short) row.modules.forEach((module) => said.add(module));
      if (other.state === 'missing' || other.state === 'part') tell(missing, name, other.word, other.broke);
      else if (other.stays) tell(stays, name, other.word);
    }
    if (isSome && inFile) {
      const { still: kept, word: why, unknown } = leftOutSettings(row, rest, table, labels);
      if (kept && file) tell(stillIn, `Some settings of ${name}`, why);
      else if (!kept) leftOutNames.push(`Some settings of ${name}`);
      about.unknown ||= unknown;
    }
    if (about.unknown) unsure.push({ text: `Not known if ${its.every((piece) => piece.held !== 'unknown' || piece.kind === 'preference') ? 'preferences' : 'settings'} of ${isApp ? name : row.letters} are in the file${row.settingsOn ? '' : '. You left them out'}` });

    const isOut = !row.on || !row.settingsOn;
    const keeping = mine.flatMap(({ kind, module }) => (kind === 'files' && look.modules.get(module!)?.kept.length ? [module!] : []));
    const keptIn = (from: Look, isSaved: boolean) => row.modules.flatMap((module) => from.modules.get(module)?.kept ?? []).filter(({ saved }) => saved === isSaved).map(({ message }) => message);
    const clean = (texts: readonly string[]) => texts.map(withoutCommands).filter(Boolean);
    const withoutKept = keeping.filter((module) => table.leftOut.has(keptOf(module)));
    return {
      ...row, name, letters: row.letters ?? row.name, state, settings: about.state, word,
      amount: isOut ? amountOf(row.kind, its.filter((piece) => piece.had?.held === 'yes'), (piece) => piece.had!.files) : amountOf(row.kind, mine.filter((piece) => piece.held === 'yes'), (piece) => piece.files),
      extensions: isApp && state === 'in' ? extensionsOf(row) : 0,
      note: noteOf(row.kind, state, about, isSome), isSome, shared: sharedWith(row, table.rows, look, labels),
      // What is left out can come back, also when it could not be read now.
      leavable: isApp || had || !row.on,
      settingsLeavable: isApp && its.length > 0 && (had || ofGroups.some((piece) => piece.held === 'yes') || !row.settingsOn || isSome),
      // The notes of the receipt are about what is not in the file, so what is in it has none.
      remarks: clean([...row.modules.flatMap((module) => answer.modules.get(module)?.remarks ?? []), ...(file ? keptIn(file, false) : [])]),
      kept: isOut || keeping.length === 0 ? null : { modules: keeping, on: withoutKept.length < keeping.length, note: withoutKept.length < keeping.length ? clean(keptIn(look, true)).join(' ') : WITHOUT_KEPT },
    };
  });

  // Endstate counts the packages of the distribution, so only the counts can be compared.
  for (const [manager, before] of file ? Object.entries(look.packages) : []) {
    const now = ownEntry(file!.packages, manager) ?? 0;
    if (now < before) unsure.push({ text: `The first look had ${before} ${sourceName(manager)} ${before === 1 ? 'package' : 'packages'}, and the file has ${now}` });
  }

  // The receipt gives the app's own warning. Keep any separate loss of its settings.
  const things = file ? table.lost.filter(({ row, module }) => module || !file.warnings.some(warning =>
    warning.code === UNREAD_APP && isAbout({ ...warning, source: warning.source ?? warning.driver }, row))) : table.lost;
  const lost = lossesOf({ ...table, lost: things }, labels);

  const gone = file ? lost : [];
  const inSave = rows.filter((row) => row.state === 'in');
  const of = (kind: SaveRowKind) => inSave.filter((row) => row.kind === kind).length;
  const counts: SaveCounts = {
    apps: of('app'), withSettings: inSave.filter((row) => row.kind === 'app' && (row.settings === 'in' || row.settings === 'part')).length,
    settingsOnly: of('settings-only'), windows: of('windows'), desktop: of('desktop'), other: of('other'),
    leftOut: rows.filter((row) => row.state === 'out').length,
  };
  const system = counts.windows + counts.desktop + counts.other;
  const ownersOf = (module: string | undefined) => {
    const those = rows.filter((row) => row.modules.includes(module ?? ''));
    const out = those.filter((row) => row.state === 'out' || !wants(row, module ?? ''));
    return (out.length > 0 ? out : those).map((row) => (row.kind === 'app' ? row.name : row.letters!));
  };
  const namedUnread = new Set<string>();
  const notes: Note[] = [
    // No row names a loss for it, and still something failed.
    ...(answer.problems.length > 0 && missing.length === 0 && gone.length === 0 ? [{ text: PROBLEM }] : []),
    ...answer.warnings.filter((warning) => isNoted(warning) && !(warning.code === 'excluded_settings_kept' && said.has(warning.moduleId ?? '')) && !(warning.code === SAME_APP && gone.length > 0 && table.lost.some(({ row, module }) => !module && isAbout(warning, row)))).map((warning) => ({
      text: textOf(warning, joinPhrases(ownersOf(warning.moduleId)) || rows.find((row) => isAbout(warning, row))?.name || (warning.code.startsWith('earlier_settings_') && warning.moduleId ? moduleName(warning.moduleId) : undefined), rows.some((row) => !row.on && isAbout(warning, row))), warning,
      ...(warning.code.startsWith('earlier_settings_') && warning.moduleId ? { key: rows.find((row) => row.modules.includes(warning.moduleId!))?.key, name: moduleName(warning.moduleId) } : {}),
    })),
    // On the receipt no card says them.
    ...inSave.filter((row) => file || (row.kind !== 'app' && row.kind !== 'settings-only')).flatMap((row) => row.remarks.filter((text) => !isNoLoss(text)).map((text) => ({ text: `${row.name}: ${text}`, key: row.key, name: row.name }))),
  ].filter((note: Note) => {
    if (!file || note.warning?.code !== UNREAD_APP || !note.warning.ref) return true;
    if (namedUnread.has(note.text)) return false;
    namedUnread.add(note.text);
    return true;
  });
  const isCut = gone.length > 0 || answer.unread.length > 0 || notes.some(isLack);
  const rowOf = (loss: Loss) => rows.find((row) => row.key === loss.key && row.kind === 'app');
  // An app whose settings can come with another try has its row on the receipt, so the title does not say it.
  const untold = missing.filter((loss) => !(loss.broke && rowOf(loss)));
  // Every app is in it, and some came without their settings for good. Then the title says just that.
  const lacks = untold.every((loss) => rowOf(loss)?.settings === 'missing') && `Saved, but ${untold.length} ${untold.length === 1 ? 'app' : 'apps'} without settings`;
  const title = isCut ? 'Saved, but not everything' : untold.length > 0 ? lacks || 'Saved, but not everything' : unsure.length > 0 ? 'Saved, but not everything is known' : 'Saved';
  const held = contentsOf(counts, answer.packages);
  const added = additions.length > 0 ? countAdditions(additions) : '';
  const contents = held ?? (added || null);
  const ofApps = [
    ...(counts.apps > 0 && counts.withSettings > 0 ? [`${counts.withSettings} with settings`] : []),
    ...(counts.apps > 0 ? packageCountPhrases(answer.packages) : []),
  ];

  return {
    rows, counts, packages: answer.packages, labels,
    contents, inBox: [contents, ...ofApps].filter(Boolean).join(', ') + (held && added ? ` and ${added}` : ''),
    besides: [
      ...ofApps,
      ...(counts.apps > 0 && counts.settingsOnly > 0 ? [groupsOf(counts.settingsOnly)] : []),
      ...(counts.apps > 0 && system > 0 ? [`${system} system ${system === 1 ? 'setting' : 'settings'}`] : []),
      ...(held && added ? [added] : []),
    ],
    missing, missingWords: wordsFor(missing, rows), stays, gone, lost, leftOut: leftOutNames, stillIn,
    unreadWords: answer.unread.length > 0 ? `Endstate couldn't read ${joinPhrases([...answer.unread])}` : null,
    unsure, notes: notes.filter((note) => !isOfLogin(note)), logins: notes.filter(isOfLogin), problems: answer.problems,
    holdsFiles: [...answer.modules.values()].some(({ id, held, files }) => held === 'yes' && files > 0 && settingsKind(id) !== 'windows'),
    addedKinds: kindsOf(additions),
    title,
    whole: title === 'Saved' && stillIn.length === 0,
    where: to ? whereIs(to) : null,
  };
}

/** An app with its settings, or only the settings. The reason says whether the look before the file still had it. */
function lossesOf({ lost: things, look, file, pieces }: Table, labels: KnownSave['labels']): Loss[] {
  const isLess = ({ row, module }: Thing) => (module
    ? pieces.some((piece) => piece.module === module && isShort(piece))
    : look.rows.some((other) => other.key === row.key));
  return [...new Set(things.map((thing) => thing.row.key))].map((key) => {
    const its = things.filter((thing) => thing.row.key === key);
    const settings = its.filter((thing) => thing.module);
    const { row } = its[0];
    const name = labels.get(key) ?? row.name;
    const some = settings.some((thing) => thing.isPart) ? 'some' : '';
    const what = settings.length === its.length
      ? (some ? 'Some settings of ' : row.kind === 'app' ? 'Settings of ' : '') + (some && row.letters ? row.letters : name)
      : settings.length > 0 ? `${name} and ${some && 'some of '}its settings` : name;
    const reasons = settings.flatMap(({ module }) => file?.modules.get(module!)?.why ?? []);
    const missing = reasons.filter((reason) => reason.is === 'missing');
    const isNew = !!file && (settings.length < its.length ? its.filter((thing) => !thing.module) : its).some(isLess);
    // It is the app itself that left, with its settings or without.
    const isSame = settings.length < its.length && !!file?.warnings.some((warning) => warning.code === SAME_APP && isAbout(warning, row));
    const why = isSame ? 'It is the same app as one that you left out' : !isNew ? 'Endstate found this before, and does not find it now' : settings.length < its.length ? 'It was there when Endstate looked for your apps'
      : asLine(wordsOf([...whyLost(missing, settings.some(({ module }) => isGoneBeside(file?.modules.get(module!)?.why ?? []))), ...reasons.filter((reason) => reason.is === 'stays')]));
    return { key: `${key}/before`, name: what, why };
  });
}

/** What to call these things that the person left out. */
export const namesOf = (things: readonly Thing[], labels: KnownSave['labels']): string[] =>
  [...new Set(toName(things).map(({ row, module }) => (module && row.kind === 'app' ? 'Settings of ' : '') + (labels.get(row.key) ?? row.name)))];

const groupsOf = (count: number) => `${count} ${count === 1 ? 'group' : 'groups'} of settings`;

/** What Save writes, in a few words, or null when there is nothing. */
function contentsOf(counts: SaveCounts, packages: SourceInventoryCounts | undefined): string | null {
  if (counts.apps > 0) return `${counts.apps} ${counts.apps === 1 ? 'app' : 'apps'}`;
  const phrases = [
    ...packageCountPhrases(packages),
    ...(counts.settingsOnly > 0 ? [groupsOf(counts.settingsOnly)] : []),
    ...NON_APP_SETTINGS_KINDS.filter((kind) => counts[kind] > 0).map((kind) => countSettingsPhrase(kind, counts[kind])),
  ];
  return phrases.length > 0 ? joinPhrases(phrases) : null;
}

function wordsFor(missing: readonly Loss[], rows: readonly KnownRow[]): string {
  const them = missing.map((loss) => rows.find((row) => row.key === loss.key)!);
  if (them.some((row) => row.kind !== 'app')) return 'with something missing';
  if (them.some((row) => row.settings === 'part')) return 'without some settings';
  return `without ${them.length === 1 ? 'its' : 'their'} settings`;
}

function whereIs({ place, path, onThisDisk }: SavedTo): string {
  if (place === 'cloud') return 'Sign in to Endstate on any computer and it’s there';
  if (!path) return 'Your browser chose the folder';
  return `In ${folderOfSaves(path.replace(/[\\/][^\\/]*$/, ''))}${onThisDisk ? '. Copy it off before you wipe this computer' : ''}`;
}
