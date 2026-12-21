/**
 * The native packages a capture or a profile records: `sourceInventory` of the manifest, and
 * `data.sourceInventoryCounts` of `capture`, a count per package manager (cli-json-contract.md).
 */

/** Packages per package manager, as `capture` reports them. */
export type SourceInventoryCounts = Record<string, number>;

/** Package names per package manager, as the manifest's `sourceInventory` lists them. */
export type SourceInventory = Record<string, string[]>;

/**
 * Splits a package identity `<manager>:<name>` (the `driver:ref` package identity of
 * cli-json-contract.md) at its first ':', so a name may hold more. Any other text gives null.
 * Whether a row is a package row is `packageRowIdentity`'s call, never a list of managers.
 */
export function splitPackageIdentity(identity: string | undefined | null): { manager: string; name: string } | null {
  if (!identity) return null;
  const separator = identity.indexOf(':');
  if (separator <= 0) return null;
  const manager = identity.slice(0, separator);
  const name = identity.slice(separator + 1);
  return name ? { manager, name } : null;
}

/**
 * The package a row stands for, or null for any other row. The engine names a source package that
 * it leaves to the person by its identity alone: the row's `id` and `name` both equal it, and so
 * does `mapping.sourceId` on a plan row (engine resolve.go, v2.35.8). A row with a display name of
 * its own is an app, whatever its id looks like.
 */
export function packageRowIdentity(
  row: { id?: string | null; name?: string | null },
  sourceId?: string | null,
): { manager: string; name: string } | null {
  if (!row.id || row.name !== row.id) return null;
  if (sourceId && sourceId !== row.id) return null;
  return splitPackageIdentity(row.id);
}

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** Packages in all, or 0 when the counts are absent: absent is never a count. */
export function sourceInventoryTotal(counts: SourceInventoryCounts | null | undefined): number {
  return Object.values(counts ?? {}).filter(positive).reduce((total, count) => total + count, 0);
}

/** One phrase per package manager that holds packages: `["12 apt packages"]`. Empty when none is known. */
export function packageCountPhrases(counts: SourceInventoryCounts | null | undefined): string[] {
  return Object.entries(counts ?? {})
    .filter(([, count]) => positive(count))
    .map(([manager, count]) => `${count} ${manager} ${count === 1 ? 'package' : 'packages'}`);
}
