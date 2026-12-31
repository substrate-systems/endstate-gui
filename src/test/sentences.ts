/**
 * The table of true sentences: what the screens of Save (`save-sentences.ts`) and Set up (`setup-sentences.ts`) say,
 * and when. `docs/ux-language.md` has the same rows, and the generated walks of both screens hold them to it. This
 * file reads a text of a screen with such a table.
 *
 * `{n}` and `{m}` are numbers, `{name}` is a name, and `{names}` and `{from}` are one name or a list. `{app|apps}` is
 * the first word for one, and the second for more. `{settings}` counts settings: "the settings of 2 apps and 1 desktop
 * setting". `{files}` names files: "“a.ini” and 2 more". `{counts}` counts them by how they ended: "2 restored, 1 failed".
 * `{day}` is a day: "14 Dec".
 */

export interface Words<Place extends string = string> {
  says: string;
  where: Place;
  when: string;
}

/** What a sentence on the screen has in the places of the table. */
export interface Said { n: number; m: number; name: string; settings: string; names: string[]; from: string[]; files: string; counts: string }
export interface Reading<S extends Words> { sentence: S; said: Said }

/** The names of a list: "A, B and C". An app with its settings is one thing of it. */
/** Inside a sentence the settings of an app begin with a small letter. Here they have the name of their tile. */
const listed = (text = ''): string[] => (text === '' ? [] : text.replace(/ and ((some of )?its settings)/g, '+$1').split(/, | and /).map((name) => name.replace('+', ' and ').replace(/^(some s|s)ettings of /, (start) => start[0].toUpperCase() + start.slice(1))));

const SETTINGS = String.raw`(?:(?:the settings of|settings for) \d+ apps?(?: and \d+ desktop settings?)?|\d+ desktop settings?)`;
const FILES = String.raw`“[^”]+”(?: and “[^”]+”| and \d+ more)?`;
const COUNT = String.raw`\d+ (?:restored|already up to date|not in saved setup|failed)`;
// A name does not read on into the next sentence.
const NAME = String.raw`(?:(?!\. ).)+`;
const PLACES: Record<string, string> = { '{day}': String.raw`\d{1,2} \p{L}+(?: \d{4})?`, '{files}': `(?<files>${FILES})`, '{counts}': `(?<counts>${COUNT}(?:, ${COUNT})*)`, '{n}': String.raw`(?<n>\d+)`, '{m}': String.raw`(?<m>\d+)`, '{settings}': `(?<settings>${SETTINGS})`, '{name}': `(?<name>${NAME})`, '{names}': `(?<names>${NAME})`, '{from}': `(?<from>${NAME})` };
const escaped = (text: string): string => text.replace(/[.*+?^$()[\]\\]/g, '\\$&');

/** The words of a sentence, as a pattern. A word for one or for more is checked with what it is about. */
function patternOf(says: string): RegExp {
  const parts = says.split(/(\{[^}]*\})/).map((part) => {
    const words = /^\{([^|]*)\|([^}]*)\}$/.exec(part);
    // The longer word first, because one can be the start of the other.
    return PLACES[part] ?? (words ? `(?:${[words[1], words[2]].sort((a, b) => b.length - a.length).map(escaped).join('|')})` : escaped(part));
  });
  return new RegExp(`^${parts.join('')}`, 'iu');
}

/** Settings of an app are more than one thing, and so is an app with its settings. */
const isOneThing = (names: readonly string[]): boolean => names.length === 1 && !/^(Some s|S)ettings of | its settings$/.test(names[0]);

/** The sentence with its number: "1 app", and never "1 apps". */
function speaksWell({ says }: Words, text: string, { n, m, settings, names }: Said): boolean {
  const words = [...says.matchAll(/\{([^|}]*)\|([^}]*)\}/g)];
  if (words.length === 0) return true;
  const isOne = says.includes('of {m} {') ? m === 1 : says.includes('{n}') ? n === 1 : says.includes('{settings}') ? /^1 /.test(settings) : says.includes('{names}') ? isOneThing(names) : undefined;
  return isOne === undefined || words.every(([, first, more]) => text.toLowerCase().includes((isOne ? first : more).toLowerCase()));
}

/** Reads a text of a place from its start to its end. Null: a part of it is in no sentence of the table. `between`: what can stand between two sentences. */
export function readerOf<S extends Words>(sentences: readonly S[]) {
  // Words can go on where a sentence of the table ends, so its last stop is no part of the pattern.
  const patterns = sentences.map((sentence) => ({ sentence, pattern: patternOf(sentence.says.replace(/\.$/, '')) }));
  return function read(where: S['where'], shown: string, between: RegExp): Array<Reading<S>> | null {
    const text = shown.replace(/\.$/, '');
    if (text === '') return [];
    const fits = patterns.filter(({ sentence }) => sentence.where === where).flatMap(({ sentence, pattern }) => {
      const found = pattern.exec(text);
      if (!found) return [];
      const { n, m, name, settings, names, from, files, counts } = found.groups ?? {};
      const said: Said = { n: Number(n ?? NaN), m: Number(m ?? NaN), name: name ?? '', settings: (settings ?? '').replace(/^(?:The settings of|settings for)/, 'the settings of'), names: listed(names), from: listed(from), files: files ?? '', counts: counts ?? '' };
      return speaksWell(sentence, found[0], said) ? [{ reading: { sentence, said }, length: found[0].length }] : [];
    }).sort((a, b) => b.length - a.length);
    for (const { reading, length } of fits) {
      const rest = text.slice(length);
      const gap = between.exec(rest);
      if (rest !== '' && gap?.index !== 0) continue;
      const more = read(where, rest.slice(gap?.[0].length ?? 0), between);
      if (more) return [reading, ...more];
    }
    return null;
  };
}
