/**
 * What a list of apps has that is no app: a part of the system, or something that other programs bring. It is saved and
 * installed like an app, and it stands after the apps, so that nobody has to look for their own apps between them.
 */

/** Windows updates are packages with the number of their article, for example "KB1234567", and nothing else in their name. An older engine says nothing of them. */
const UPDATE = /^KB\d{6,8}$/i;

export const PARTS_TITLE = 'Tools, parts and drivers';

/** `kind`: what the engine says of it: "tool" is a tool, a library, a runtime or a driver. `texts`: its name, and what package managers call it. */
export const isPart = (kind: unknown, ...texts: ReadonlyArray<string | null | undefined>): boolean => kind === 'tool' || texts.some((text) => !!text && UPDATE.test(text.trim()));

/** The apps first, then the parts, each in the order that they have. */
export function partsLast<T>(rows: readonly T[], isOne: (row: T) => boolean | undefined): T[] {
  return [...rows.filter((row) => !isOne(row)), ...rows.filter((row) => isOne(row))];
}
