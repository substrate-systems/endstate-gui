/**
 * The native packages a capture or a profile records: `sourceInventory` of the manifest, and
 * `data.sourceInventoryCounts` of `capture`, a count per package manager (cli-json-contract.md).
 */

/** Packages per package manager, as `capture` reports them. */
export type SourceInventoryCounts = Record<string, number>;

/** Package names per package manager, as the manifest's `sourceInventory` lists them. */
export type SourceInventory = Record<string, string[]>;

// The managers a source inventory can name are a closed set: the manifest validator accepts only
// these four. Plan rows identify such a package as `<manager>:<name>` (the `driver:ref` identity
// of cli-json-contract.md). Other `x:y` ids, such as `winget:Example.App`, are not package rows.
const INVENTORY_MANAGERS: readonly string[] = ['apt', 'dnf', 'pacman', 'zypper'];

/** `apt:htop` as `{ manager: 'apt', name: 'htop' }`; null for any other text. */
export function splitPackageIdentity(identity: string | undefined | null): { manager: string; name: string } | null {
  if (!identity) return null;
  const separator = identity.indexOf(':');
  if (separator <= 0) return null;
  const manager = identity.slice(0, separator);
  const name = identity.slice(separator + 1);
  return INVENTORY_MANAGERS.includes(manager) && name ? { manager, name } : null;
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
