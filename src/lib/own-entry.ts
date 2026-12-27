/**
 * The entry of a list by a text that comes from a file, the engine or the storage. Such a text can be the name of
 * something that every object has, for example "constructor", and that is no entry of the list.
 */
export function ownEntry<T>(list: Readonly<Record<string, T>> | Readonly<Partial<Record<string, T>>> | null | undefined, key: string | null | undefined): T | undefined {
  return list && typeof key === 'string' && Object.prototype.hasOwnProperty.call(list, key) ? list[key] : undefined;
}

/** The same list without what every object has, so that any text can be a key of it and can be set. */
export const plainList = <T>(entries: Iterable<readonly [string, T]> = []): Record<string, T> => {
  const list = Object.create(null) as Record<string, T>;
  for (const [key, value] of entries) list[key] = value;
  return list;
};
