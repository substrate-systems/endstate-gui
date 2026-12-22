/**
 * Text that a setup brings: the names of apps, settings, files and the setup itself. Whoever made the
 * setup wrote it, so on screen it must never read as Endstate's own words. A name on a row of its own is
 * a `plainName`; a name inside a sentence is a `quotedName`. The raw text stays the key that joins rows
 * and goes back to the engine, so only the place that shows a name cleans it.
 */

/** The most characters that a name takes. Real names of packages stay below it. */
const NAME_LENGTH = 80;

/**
 * A text on one line, without the characters that show nothing or turn the reading direction. The two
 * joiners stay: some scripts and emoji need them. Empty for a text that the engine did not send.
 */
export function oneLine(text: string | null | undefined): string {
  return (text ?? '')
    .replace(/[\s\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/\p{Cc}/gu, '')
    .replace(/\p{Cf}/gu, (mark) => (mark === '\u200C' || mark === '\u200D' ? mark : ''))
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** The first of these names that shows something, on one line and short. Empty when none does. */
export function plainName(...names: Array<string | null | undefined>): string {
  for (const candidate of names) {
    const name = oneLine(candidate);
    if (!/[^\s\u200C\u200D]/u.test(name)) continue;
    const characters = [...name];
    return characters.length > NAME_LENGTH ? `${characters.slice(0, NAME_LENGTH - 1).join('').trimEnd()}…` : name;
  }
  return '';
}

/** A name for a sentence, in quotation marks that the name itself cannot close. Empty without a name. */
export function quotedName(...names: Array<string | null | undefined>): string {
  const name = plainName(...names);
  return name && `“${name.replace(/[“”„‟"]/g, "'")}”`;
}
