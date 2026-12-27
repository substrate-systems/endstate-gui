/**
 * How a file comes into the folder of the saves: by browse, by drop or by a
 * double-click on it. There is one way in, {@link importProfile}.
 *
 * The ending of the name decides what a file is. One with the ending
 * `.endstate` or `.zip` is a save file: the app does not read it. It copies the
 * file into the folder under a name that the list leaves out, gives that copy
 * to the engine's `profile inspect`, and gives the copy its name when the
 * engine takes it. A name that is there already stays, and the copy gets a
 * free one. When the engine refuses the copy, the app removes it.
 *
 * Every other file is a plain setup file, which the app's own validator reads.
 *
 * A file arrives as a path (the desktop app) or as a DOM `File` without a path
 * (a browser, or the dev bridge). A path is copied on the disk, so the bytes of
 * a save never cross the bridge as text (issue #187).
 */

import { isBundlePath, isManifestPath } from './profile-extensions';

/** The `invoke` of the bridge, as far as an import needs it: each command answers with a path. */
export type ImportInvoke = (
  cmd: string,
  args?: Record<string, unknown>,
) => Promise<string>;

/** A file to import: where it lies, or the file itself when it has no path. */
export type ImportSource = { path: string } | { file: File };

/** What an import asks the engine about a save file. */
export interface SaveFileEngine {
  /** Why this engine cannot take a save file, as a sentence for the person, or null when it can. */
  block: string | null;
  /** Gives the file to `profile inspect`. It rejects with a {@link SaveRefused} when the engine does not take the file. */
  inspect: (path: string) => Promise<unknown>;
}

/** The engine did not take a save file. The message and the advice are its own words. */
export class SaveRefused extends Error {
  constructor(message: string, readonly advice?: string) {
    super(message);
    this.name = 'SaveRefused';
  }
}

/** This engine cannot take a save file at all. The message is the whole sentence for the person. */
export class EngineTooOld extends Error {
  constructor(sentence: string) {
    super(sentence);
    this.name = 'EngineTooOld';
  }
}

/** The name of the file that a source brings. */
export function importedFileName(source: ImportSource): string {
  return 'path' in source ? source.path.split(/[/\\]/).pop() || '' : source.file.name;
}

/** The bytes of a file as base64, for a file that has no path. */
export async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/** The engine's part in an import, or a way to it that only the import of a save file takes. */
export type SaveFileEngineSource = SaveFileEngine | (() => Promise<SaveFileEngine>);

/** A save file: copy, the engine's `profile inspect` of the copy, then the name. */
async function importSaveFile(source: ImportSource, profilesDir: string, invoke: ImportInvoke, from: SaveFileEngineSource, makeFolder: () => Promise<void>): Promise<string> {
  const engine = typeof from === 'function' ? await from() : from;
  // Nothing is written for an engine that cannot read what would be written.
  if (engine.block) throw new EngineTooOld(engine.block);
  const fileName = importedFileName(source);
  await makeFolder();
  const stagedPath = 'path' in source
    ? await invoke('stage_save_file', { sourcePath: source.path, profilesDir })
    : await invoke('stage_save_bytes', { data: await fileToBase64(source.file), fileName, profilesDir });
  try {
    await engine.inspect(stagedPath);
    return await invoke('keep_staged_save', { stagedPath, fileName, profilesDir });
  } catch (err) {
    // The start of the app removes a copy that stays here, once it is a day old.
    await invoke('discard_staged_save', { stagedPath, profilesDir }).catch(() => undefined);
    throw err;
  }
}

/**
 * Imports one file into the folder of the saves and returns the path that it has there. Null for a file without a path
 * whose name has none of the endings that Endstate imports. `makeFolder` runs before the first file is written, so
 * nothing is made for a file that stays out.
 */
export async function importProfile(source: ImportSource, profilesDir: string, invoke: ImportInvoke, engine: SaveFileEngineSource, makeFolder: () => Promise<void> = async () => {}): Promise<string | null> {
  if (isBundlePath(importedFileName(source))) return importSaveFile(source, profilesDir, invoke, engine, makeFolder);
  if (!('path' in source) && !isManifestPath(source.file.name)) return null;
  await makeFolder();
  if ('path' in source) return invoke('import_profile', { sourcePath: source.path, profilesDir });
  return invoke('import_profile_text', { content: await source.file.text(), fileName: source.file.name, profilesDir });
}
