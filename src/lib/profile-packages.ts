import { invoke } from '@/lib/tauri-bridge';
import { parseJsonc, type ProfileManifest } from '@/lib/jsonc-parse';
import type { SourceInventory } from '@/lib/source-inventory';

/** The `sourceInventory` of manifest text: package names per package manager. A manager with no names is left out. */
export function parseSourceInventory(manifestText: string): SourceInventory {
  const listed = parseJsonc<ProfileManifest>(manifestText).sourceInventory;
  const inventory: SourceInventory = {};
  for (const [manager, names] of Object.entries(listed ?? {})) {
    const valid = Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string' && name.trim() !== '') : [];
    if (valid.length > 0) inventory[manager] = valid;
  }
  return inventory;
}

/**
 * The native packages a saved profile lists. `profile inspect` does not report them, so the
 * manifest is the only source. Null when the manifest cannot be read: unknown, never "none".
 */
export async function readProfilePackages(manifestPath: string): Promise<SourceInventory | null> {
  try {
    return parseSourceInventory(await invoke<string>('read_text_file', { path: manifestPath }));
  } catch {
    return null;
  }
}
