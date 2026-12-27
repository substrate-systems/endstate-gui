import { invoke } from '@/lib/tauri-bridge';
import { parseJsonc, type ProfileManifest } from '@/lib/jsonc-parse';
import type { SourceInventory } from '@/lib/source-inventory';
import { plainList } from '@/lib/own-entry';
import { isBundlePath } from '@/lib/profile-extensions';

/** The package names per package manager in a `sourceInventory`. A manager with no names is left out. */
function listedPackages(listed: unknown): SourceInventory {
  const inventory: SourceInventory = plainList();
  for (const [manager, names] of Object.entries(listed && typeof listed === 'object' && !Array.isArray(listed) ? listed : {})) {
    const valid = Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string' && name.trim() !== '') : [];
    if (valid.length > 0) inventory[manager] = valid;
  }
  return inventory;
}

/** The `sourceInventory` of manifest text: package names per package manager. A manager with no names is left out. */
export function parseSourceInventory(manifestText: string): SourceInventory {
  return listedPackages(parseJsonc<ProfileManifest>(manifestText).sourceInventory);
}

/** The packages that an answer of `profile inspect` names in its `sourceInventory`. Null when it names none. */
export function inventoryOf(sourceInventory: unknown): SourceInventory | null {
  const inventory = listedPackages(sourceInventory);
  return Object.keys(inventory).length > 0 ? inventory : null;
}

/**
 * The native packages that a plain setup file lists, from its text. Null when the file cannot be read: unknown, never
 * "none". A save file is not opened here: its packages are the ones that `profile inspect` names.
 */
export async function readProfilePackages(manifestPath: string): Promise<SourceInventory | null> {
  if (isBundlePath(manifestPath)) return null;
  try {
    return parseSourceInventory(await invoke<string>('read_text_file', { path: manifestPath }));
  } catch {
    return null;
  }
}
