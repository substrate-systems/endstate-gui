import { invoke } from './tauri-bridge';
import { getMetaPath } from '../file-discovery';

export interface ProfileMetadata {
  displayName?: string;
}

/**
 * A new profile's name is taken when its manifest or its sidecar exists. The
 * native save never overwrites a sidecar, so a sidecar left behind by a deleted
 * manifest would otherwise make the save fail.
 */
export async function profilePathTaken(path: string): Promise<boolean> {
  for (const candidate of [path, getMetaPath(path)]) {
    if (candidate && await invoke<boolean>('check_file_exists', { path: candidate })) return true;
  }
  return false;
}

/** Manifest and optional sidecar are committed by one native transaction. */
export async function saveNewProfile(path: string, content: string, displayName?: string): Promise<void> {
  if (!content.trim()) throw new Error('No capture draft available. Please run Capture again.');
  await invoke('save_profile', { path, content,
    metadata: displayName ? JSON.stringify({ displayName }, null, 2) : null, createNew: true });
}

/**
 * Read profile metadata from the .meta.json file.
 * Returns null if the file doesn't exist or can't be read.
 */
export async function readProfileMetadata(setupPath: string): Promise<ProfileMetadata | null> {
  try {
    const metaPath = getMetaPath(setupPath);
    if (!metaPath) return null;
    const exists = await invoke<boolean>('check_file_exists', { path: metaPath });
    if (!exists) return null;
    
    const content = await invoke<string>('read_text_file', { path: metaPath });
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * Save profile metadata to the .meta.json file.
 * Creates the file if it doesn't exist, updates if it does.
 */
export async function saveProfileMetadata(setupPath: string, metadata: ProfileMetadata): Promise<void> {
  const metaPath = getMetaPath(setupPath);
  if (!metaPath) throw new Error('A save file has no metadata file');
  const content = JSON.stringify(metadata, null, 2);
  await invoke('save_profile', { path: metaPath, content, metadata: null, createNew: false });
}

/**
 * Delete a profile and what it owns inside the setups folder: its manifest and
 * sidecar, an imported bundle's whole folder, or a save file alone. The native
 * command decides what the profile owns and refuses anything outside the setups folder.
 */
export async function deleteProfileFiles(setupPath: string, profilesDirectory: string): Promise<void> {
  await invoke('delete_profile', { path: setupPath, profilesDir: profilesDirectory });
}
