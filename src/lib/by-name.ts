/** One comparison for every list of apps. `localeCompare` with options builds a new one for each pair, which is slow with 200 apps. */
const names = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** The order that a list of apps has everywhere in the app. */
export const byName = (a: { name: string }, b: { name: string }): number => names.compare(a.name, b.name);
