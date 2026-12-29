/**
 * Text that a setup brings: the names of apps, settings, files and the setup itself. Whoever made the
 * setup wrote it, so on screen it must never read as Endstate's own words. A name on a row of its own is
 * a `plainName`; a name inside a sentence is a `quotedName`. The raw text stays the key that joins rows
 * and goes back to the engine, so only the place that shows a name cleans it.
 */
import type { ApplyAction } from '@/types';

/** The most marks that one letter keeps. Real words need up to three. */
const MARKS = 4;

/** Most names are this already, and a screen asks for hundreds of them again and again. */
const IS_PLAIN = /^[!-~]+(?: [!-~]+)*$/;

/**
 * A text on one line, without the characters that show nothing or turn the reading direction, and with
 * no letter below a pile of marks. The two joiners stay: some scripts and emoji need them. Empty for a
 * text that the engine did not send.
 */
export function oneLine(text: string | null | undefined): string {
  if (!text || IS_PLAIN.test(text)) return text ?? '';
  return text
    .replace(/[\s\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu, (mark) => (mark === '\u200C' || mark === '\u200D' ? mark : ''))
    .replace(/(?:\p{M}[\u200C\u200D]*)+/gu, (marks) => marks.match(/\p{M}[\u200C\u200D]*/gu)!.slice(0, MARKS).join(''))
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** The first of these names that shows something, on one line and in full: the screen wraps it. Empty when none does. */
export function plainName(...names: Array<string | null | undefined>): string {
  for (const candidate of names) {
    const name = oneLine(candidate);
    if (/[^\s\u200C\u200D]/u.test(name)) return name;
  }
  return '';
}

/** What an installer adds to the name of its app: for whom, for which processor, and which version. */
const ADDED = [
  /\s*\((?:x64|x86|arm64|amd64|(?:32|64)-?bit|user|current user|all users|machine)(?:[ ,][^()]*)?\)/gi,
  /\s+(?:version\s+|release\s+)?v?\d+(?:\.\d+)+(?:-x64|-x86)?$/i,
  /\s+(?:x64|x86|arm64|amd64|(?:32|64)-?bit)$/i,
  /\s+[-–—]$/,
];

/** The name of an app as its maker writes it: "7-Zip" for "7-Zip 25.01 (x64)". */
export function briefName(name: string): string {
  let brief = name;
  for (let before = ''; before !== brief;) {
    before = brief;
    for (const added of ADDED) brief = brief.replace(added, '').trim() || brief;
  }
  return brief;
}

/** Each of these names in brief, and in full where two would then be the same. */
export function briefNames(names: readonly string[]): string[] {
  const count = new Map<string, number>();
  const brief = names.map(briefName);
  for (const name of brief) count.set(name.toLowerCase(), (count.get(name.toLowerCase()) ?? 0) + 1);
  return brief.map((name, at) => (count.get(name.toLowerCase()) === 1 ? name : names[at]));
}

/** These rows with their names as `briefNames` has them. */
export function inBrief<Row extends { name: string }>(rows: readonly Row[]): Row[] {
  const names = briefNames(rows.map(({ name }) => name));
  return rows.map((row, at) => ({ ...row, name: names[at] }));
}

/** The most characters that a name takes where many apps stand close together. Real names of packages stay below it. */
const NAME_LENGTH = 80;

/** A name as `plainName` has it, and short. */
export function shortName(...names: Array<string | null | undefined>): string {
  const name = plainName(...names);
  const characters = [...name];
  return characters.length > NAME_LENGTH ? `${characters.slice(0, NAME_LENGTH - 1).join('').trimEnd()}…` : name;
}

/** Each mark that can pass for the one that ends a quotation. */
const QUOTATION_MARKS = /["“”„‟«»‹›❝❞〝〞〟＂″ˮ]/g;

/** A name for a sentence, in quotation marks that the name itself cannot close. Empty without a name. */
export function quotedName(...names: Array<string | null | undefined>): string {
  const name = plainName(...names);
  return name && `“${name.replace(QUOTATION_MARKS, "'")}”`;
}

/** The name of a save. A person gives it, so it can read as words of the sentence. One that looks like a file name needs no marks. */
export function saveNameIn(...names: Array<string | null | undefined>): string {
  const name = plainName(...names);
  return /^[\p{L}\p{N}]+([-_.][\p{L}\p{N}]+)*$/u.test(name) ? name : quotedName(name);
}

/** The name of a package manager. A setup can write any text where one stands, so what is not one word is in quotation marks. */
export const managerName = (name: string | null | undefined): string => {
  const text = plainName(name);
  return /^[\w.+-]*$/.test(text) ? text : quotedName(text);
};

/** What a setup wrote of an app, and the engine can repeat in its own sentence about it. */
export type SetupTexts = Partial<Pick<ApplyAction, 'id' | 'ref' | 'name' | 'source' | 'otherSource' | 'version' | 'manual' | 'mapping' | 'reason' | 'message'>>;
const textsIn = ({ id, ref, name, source, otherSource, version, manual, mapping, reason, message }: SetupTexts): string[] => [
  id, ref, ref?.split('#')[0], name, source, otherSource, version, mapping?.sourceId, mapping?.carriedBy, manual?.verifyPath,
  // The engine filled in the variables of these places, so its sentence does not have them as the setup wrote them.
  reason === 'network_path_not_checked' ? message?.slice(message.indexOf(': ') + 2) : undefined,
  /^Missing at (.+)$/s.exec(message ?? '')?.[1],
].flatMap((text) => (text ? [text, text.trim()] : []));

/**
 * A sentence of the engine about an app, with each text of the setup in it in quotation marks. `read` makes the words for
 * the screen. It works on a mark in place of each text, so it cannot cut one in two and leave a part without its quotation
 * marks. One plain word needs none: it says nothing by itself, and the engine can use it as its own.
 */
export function withQuotedTexts<T extends string | null | undefined>(message: string | null | undefined, app: SetupTexts, read: (text: string) => T): T {
  // Most apps have no sentence, and the pattern below is not free: with some hundred apps it held up the page.
  if (!message) return read('');
  const texts = [...new Set(textsIn(app))].filter((text) => /[^\p{L}\p{N}_-]/u.test(text)).sort((a, b) => b.length - a.length);
  const bare = (message ?? '').replace(/[\uE000\uE001]/g, '');
  const pattern = texts.map((text) => text.replace(/[\uE000\uE001]/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean).join('|');
  if (!pattern) return read(bare);
  const found: string[] = [];
  const marked = bare.replace(new RegExp(`(?<![\\p{L}\\p{N}_])(["'“]?)(${pattern})(["'”]?)(?![\\p{L}\\p{N}_])`, 'gu'), (_match, open: string, text: string, close: string) => {
    const mark = `\uE000${found.push(text) - 1}\uE001`;
    return open && close ? mark : `${open}${mark}${close}`;
  });
  return read(marked)?.replace(/\uE000(\d+)\uE001/g, (_mark, at: string) => quotedName(found[Number(at)])) as T;
}

/** An id for a sentence, in the same quotation marks. It keeps a space at its start or end, because the engine counts it. */
export function quotedId(id: string | null | undefined): string {
  const quoted = quotedName(id);
  if (!id || !quoted) return '';
  return `“${/^\s/.test(id) ? '\u00A0' : ''}${quoted.slice(1, -1)}${/\s$/.test(id) ? '\u00A0' : ''}”`;
}

/** An option or a command for a terminal, such as `--confirm` or `endstate saves list`. */
const A_COMMAND = /(?:^|[\s"'`(])--?[a-zA-Z][\w-]*|(?<![.\w])endstate [a-z]/;
const sentencesOf = (text: string | null | undefined): string[] => oneLine(text).split(/(?<=[.!?]) /);

/**
 * One rule for every line on a screen: each of several sentences ends with a stop, and a single one or a label has none.
 * A short word with a capital, as "Dr.", ends no sentence. A sentence of the engine can begin with a path.
 */
export function asLine(text: string): string {
  const bare = text.trim().replace(/(?<=[^.…])\.$/, '');
  return /(?:\p{Ll}{2}|[\d”’)])[.!?]”? (?=[\p{Lu}“\d/])/u.test(bare) && !/[.!?…]$/.test(bare) ? `${bare}.` : bare;
}

/** The line below a title and the words beside a switch have no stop at their end, also after several sentences. */
export const withoutStop = (text: string): string => text.replace(/\.$/, '');

/** What the engine advises, for a person at a window. Undefined when it is a command to type. */
export function adviceText(remediation: string | null | undefined): string | undefined {
  const text = oneLine(remediation);
  return text && !A_COMMAND.test(text) ? text : undefined;
}

/** The advice up to the sentence that names a command, because what follows builds on it. Empty when nothing is left. */
export function adviceBeforeCommand(remediation: string | null | undefined): string {
  const sentences = sentencesOf(remediation);
  const at = sentences.findIndex((sentence) => A_COMMAND.test(sentence));
  return (at < 0 ? sentences : sentences.slice(0, at)).join(' ');
}

/** What the engine says, without the sentences that name a command. Empty when nothing is left. */
export const withoutCommands = (message: string | null | undefined): string => sentencesOf(message).filter((sentence) => !A_COMMAND.test(sentence)).join(' ');

const QUOTED = /`[^`]*`/g;
/** A number that stands as a word outside of a command, as in "3 programs". */
const A_COUNT = /(?<!\S)\d+(?=\s)/g;
/** The counts in a text of the engine. */
export const countsIn = (text: string): number[] => (text.replace(QUOTED, '').match(A_COUNT) ?? []).map(Number);
/**
 * What the engine says of something that this app counts itself, without the engine's number: `instead` stands for the
 * first sentence with a count, and any other one is left out. Each command stays.
 */
export function withoutCounts(message: string, instead: string): string {
  const sentences = message.match(/(?:`[^`]*`|[^])+?(?:[.!?](?=\s)|$)\s*/g) ?? [];
  let isSaid = false;
  return sentences.flatMap((sentence) => {
    if (countsIn(sentence).length === 0) return sentence.trim();
    const words = isSaid ? [] : [instead];
    isSaid = true;
    return [...words, ...(sentence.match(QUOTED) ?? [])];
  }).join(' ');
}

/** What only a person at a terminal can do or knows. The name of an app can have a part with one hyphen before it. */
// nosemgrep: ep-word-search-js -- terms of the terminal in the sentences of the engine, which are English
const FOR_A_TERMINAL = /\brun (?:["'`“]|(?:apply|capture|plan|rebuild|restore|revert|rollback|verify)\b)|\b(?:this|the) command\b|\bmanifest\b|\bconfig(?:uration)? sets?\b/i;
const AN_OPTION = /(?:^|[\s"'`(])--[a-zA-Z]|(?<![.\w])endstate [a-z]/;
/** The reason code that the engine writes before some of its sentences: `some_code: …`. */
export const withoutCode = (message: string | null | undefined): string => oneLine(message).replace(/^[a-z]+(?:_[a-z]+)+(?::\s+|$)/, '');
/** What the engine says to a person: without a code, and without the sentences for a terminal. Empty when nothing is left. */
export const plainSentences = (message: string | null | undefined): string =>
  sentencesOf(withoutCode(message)).filter((sentence) => !AN_OPTION.test(sentence) && !FOR_A_TERMINAL.test(sentence)).join(' ');

/** A text of the setup behind a label. `none` stands for a text that shows nothing. */
export const labelled = (label: string, text: string | null | undefined, none = ''): string => `${label}: ${plainName(text) || none}`;
