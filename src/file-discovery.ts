import { AnswerShapeError } from './lib/answer-shape';
import { messageOf } from './lib/ask-engine';
import { backendErrorMessage } from './lib/import-errors';
import { isBundlePath } from './lib/profile-extensions';
import { profilePathKey } from './lib/profile-import';
import { oneLine, quotedName } from './lib/setup-text';
import { invoke } from './lib/tauri-bridge';

/**
 * ProfileDescriptor: First-class profile object.
 * Represents a setup profile with optional metadata.
 * .meta.json files are implementation details and never appear as profiles.
 */
export interface ProfileDescriptor {
  /** Stable ID derived from basename (e.g., "setup_2024-01-15") */
  id: string;
  availability?: 'local' | 'online-only';
  /** Path to the setup file (setup_*.json or setup_*.jsonc) */
  setupPath: string;
  /** Path to the metadata file (optional, may not exist). A save file has none. */
  metaPath: string | null;
  /** User-provided display name from metadata (optional) */
  displayName?: string;
  /** Computed label: displayName if present, else fallback to id */
  label: string;
  /** Profile summary from validation (optional) */
  summary?: ProfileSummary;
  /** Why this save file cannot be opened, as a sentence for the person: the engine's message, or what to update. */
  problem?: string;
  /** The time of the file, so that what is known of it can go when it changes. */
  modified?: number;
}

/**
 * Profile summary returned from validation.
 */
export interface ProfileSummary {
  name: string;
  version: number;
  appCount: number;
  captured?: string;
}

/**
 * Validation result from the engine.
 */
export interface ValidationResult {
  valid: boolean;
  errors: Array<{ code: string; message: string }>;
  summary?: ProfileSummary;
}

/** @deprecated Use ProfileDescriptor instead */
export interface DiscoveredProfile {
  name: string;
  path: string;
  availability?: 'local' | 'online-only';
  displayName?: string;
  /** Why this save file cannot be opened, as a sentence for the person. */
  problem?: string;
  /** The time of the file. */
  modified?: number;
  /** The file has a password. */
  locked?: boolean;
}

/**
 * The engine's part in the list. A save file is a file with the ending `.endstate` or `.zip`: the app does not read it,
 * and the engine says whether it can.
 */
export interface SaveFileList {
  /** Why this engine cannot take a save file, as a sentence for the person, or null when it can. */
  block: string | null;
  /** `profile validate` of the file. It rejects when the engine said neither yes nor no. */
  validate: (path: string) => Promise<ValidationResult>;
  /** Those of the files that have a password. */
  lockedAmong?: (paths: readonly string[]) => Promise<string[]>;
}

interface ProfileMetadata {
  displayName?: string;
}

/** A file in the profiles folder that is not a usable profile, with the validator's reason. */
export interface SkippedProfileFile {
  path: string;
  reason: string;
}

/**
 * Discovery result. A file left out of the list and a folder that could not be
 * read are reported here, never dropped, so the UI can say why a profile is
 * missing.
 */
export interface ProfileDescriptorDiscovery {
  descriptors: ProfileDescriptor[];
  skipped: SkippedProfileFile[];
  /** Why the folder could not be read; null when it was read. */
  error: string | null;
  /** The folder does not exist yet; the first save creates it. */
  folderMissing?: boolean;
  /** The save files on this computer, for {@link askAboutSaves}. */
  saves: ListedEntry[];
}

export interface ProfileDiscovery {
  profiles: DiscoveredProfile[];
  skipped: SkippedProfileFile[];
  saves: ListedEntry[];
  error: string | null;
  folderMissing?: boolean;
}

export type ListedEntry = { path: string; availability: 'local' | 'online-only'; metadataAvailable: boolean; size?: number | null; modified?: number | null };

/** When a file of the folder was written last, or null when the system does not say it. */
export async function writtenAt(directory: string, path: string): Promise<string | null> {
  const listed = await invoke<ListedEntry[] | { entries: ListedEntry[] }>('list_manifest_files', { directory, includeAvailability: true });
  const file = (Array.isArray(listed) ? listed : listed?.entries ?? []).find((entry) => typeof entry?.path === 'string' && profilePathKey(entry.path) === profilePathKey(path));
  return typeof file?.modified === 'number' ? new Date(file.modified).toISOString() : null;
}

/** The answers of the engine about save files, each for the path, the size and the time of the file that it is about. */
const saveFileAnswers = new Map<string, { size: number; modified: number; answer: ValidationResult }>();
/** The engine reads one save file at a time. */
let saveFileTurn: Promise<unknown> = Promise.resolve();

/** Counts the engines, so that a late answer of an earlier one is not kept for the engine of now. */
let saveFileEngines = 0;

/** Forgets the kept answers, and waits for none that is still out: another engine can answer otherwise. */
export function forgetSaveFileAnswers(): void {
  saveFileAnswers.clear();
  saveFileTurn = Promise.resolve();
  saveFileEngines += 1;
}

/** The kept answer about a save file, while its size and its time are the ones that the answer is about. */
function keptAnswer({ path, size, modified }: ListedEntry): ValidationResult | undefined {
  const kept = saveFileAnswers.get(path);
  return kept && kept.size === size && kept.modified === modified ? kept.answer : undefined;
}

/** What the row of a save file says about an answer: nothing when the engine takes the file. */
function problemIn(answer: ValidationResult): string | undefined {
  if (answer.valid) return undefined;
  const said = answer.errors.map((error) => oneLine(error.message)).filter(Boolean).join(' ');
  // A no without a reason gives the row nothing to say.
  return said || messageOf(new AnswerShapeError('reason'));
}

/**
 * Asks the engine about the save files of a list, one after another, and tells what each row says. The list is on screen
 * before that, so a file that takes long, or an engine that does not answer, holds back no row. It ends when `isCurrent`
 * says that a newer list took over.
 */
export async function askAboutSaves(
  saves: readonly ListedEntry[],
  engine: () => Promise<SaveFileList>,
  tell: (path: string, problem: string | undefined, locked: boolean) => void,
  isCurrent: () => boolean,
): Promise<void> {
  if (saves.length === 0) return;
  const asked = await engine();
  const withPassword = new Set(await asked.lockedAmong?.(saves.map(({ path }) => path)));
  await Promise.all(saves.map(async (entry) => {
    // Nobody can look into a file with a password, and its page says what an engine without one cannot do.
    if (withPassword.has(entry.path)) {
      if (isCurrent()) tell(entry.path, undefined, true);
      return;
    }
    // An engine that cannot read a save file is not given one.
    const { block } = asked;
    let problem = block ?? undefined;
    if (!block) {
      try {
        const answer = await validateSaveFile(entry, asked, isCurrent);
        if (!answer) return;
        problem = problemIn(answer);
      } catch (err) {
        problem = messageOf(err);
      }
    }
    if (isCurrent()) tell(entry.path, problem, false);
  }));
}

/**
 * The engine's answer about one save file: the kept one while the file is the same, else a new one in its turn. Null when
 * a newer list took over before the turn came.
 */
function validateSaveFile(entry: ListedEntry, saveFiles: SaveFileList, isCurrent: () => boolean): Promise<ValidationResult | null> {
  const { path, size, modified } = entry;
  const engine = saveFileEngines;
  const answer = saveFileTurn.then(async () => {
    if (!isCurrent()) return null;
    const kept = keptAnswer(entry);
    if (kept) return kept;
    const fresh = await saveFiles.validate(path);
    if (engine !== saveFileEngines) return null;
    if (typeof size === 'number' && typeof modified === 'number') saveFileAnswers.set(path, { size, modified, answer: fresh });
    else saveFileAnswers.delete(path);
    return fresh;
  });
  saveFileTurn = answer.catch(() => undefined);
  return answer;
}

/**
 * Check if a filename is a metadata file (*.meta.json)
 */
function isMetaFile(filename: string): boolean {
  return filename.toLowerCase().endsWith('.meta.json');
}

/**
 * A capture bundle's root holds `manifest.jsonc` beside `metadata.json`
 * (engine docs/contracts/capture-artifact-contract.md, INV-CAPTURE-5), so the
 * metadata of an extracted bundle is bundle data, not a profile. In a folder below the setups
 * folder it stays bundle data when the manifest is gone, for example after a delete that left a
 * sync conflict copy: the copy still reads it, and nothing may delete it. A `metadata.json`
 * loose in the setups folder itself is bundle data only with a `manifest.jsonc` beside it.
 */
function isBundleMetadata(path: string, listed: readonly string[], directory: string): boolean {
  if (fileNameOf(path).toLowerCase() !== 'metadata.json') return false;
  const folder = path.slice(0, path.length - fileNameOf(path).length);
  const root = (text: string) => text.replace(/[\\/]+$/, '');
  if (root(folder) !== root(directory)) return true;
  return listed.some((other) =>
    other.slice(0, other.length - fileNameOf(other).length) === folder
    && fileNameOf(other).toLowerCase() === 'manifest.jsonc');
}

/**
 * Get the metadata path for a setup file. A save file has none: `NAME.meta.json` belongs to the setup file `NAME.jsonc`.
 */
export function getMetaPath(setupPath: string): string | null {
  return isBundlePath(setupPath) ? null : setupPath.replace(/\.(jsonc?|json5)$/i, '.meta.json');
}

/**
 * Read profile metadata from the .meta.json file
 */
async function readProfileMetadata(setupPath: string): Promise<ProfileMetadata | null> {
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
 * Validate a profile file against the Endstate profile contract.
 * Uses the engine validator via Tauri command.
 */
export async function validateProfile(path: string): Promise<ValidationResult> {
  try {
    const result = await invoke<ValidationResult>('validate_profile', { path });
    return result;
  } catch (err) {
    return {
      valid: false,
      errors: [{ code: 'VALIDATION_ERROR', message: backendErrorMessage(err) }],
    };
  }
}

/**
 * Discover all profiles in a directory.
 * Returns ProfileDescriptor objects with merged metadata.
 * Excludes .meta.json files from the list, and reports each invalid manifest
 * in `skipped` with the validator's reason.
 *
 * Profile validity is determined by the engine's profile contract:
 * - Must have version field (number, supported values 1 or 2)
 * - Must have apps field (array)
 *
 * A save file (`.endstate` or `.zip`) is not opened here. Each one has a row, with what the engine said about it before
 * while the file is the same. `saves` names the ones on this computer, and {@link askAboutSaves} asks the engine.
 */
export async function discoverProfileDescriptors(directory: string): Promise<ProfileDescriptorDiscovery> {
  if (!directory || !directory.trim()) {
    return { descriptors: [], skipped: [], saves: [], error: null };
  }

  try {
    // The native command answers { entries, folderMissing }; older callers and
    // mocks answer a bare array of paths or entries.
    const listed = await invoke<Array<string | ListedEntry> | { entries: ListedEntry[]; folderMissing?: boolean }>('list_manifest_files', { directory, includeAvailability: true });
    const raw = Array.isArray(listed) ? listed : listed?.entries ?? [];
    const folderMissing = !Array.isArray(listed) && listed?.folderMissing === true;
    const entries = raw.map(entry => typeof entry === 'string' ? { path: entry, availability: 'local' as const, metadataAvailable: true } : entry);
    const byPath = new Map(entries.map(entry => [entry.path, entry]));
    const files = entries.map(entry => entry.path);
    if (files.length === 0) {
      return { descriptors: [], skipped: [], saves: [], error: null, ...(folderMissing ? { folderMissing } : {}) };
    }

    // Filter out .meta.json files and bundle metadata - they are not profiles
    const candidateFiles = files.filter(path => {
      if (!path || typeof path !== 'string') return false;
      const filename = path.split(/[/\\]/).pop() || '';
      return !isMetaFile(filename) && !isBundleMetadata(path, files, directory);
    });
    
    const saves: ListedEntry[] = [];
    const timeOf = (entry?: ListedEntry) => (typeof entry?.modified === 'number' ? { modified: entry.modified } : {});

    // Validate each candidate and only include valid profiles
    const profileResults = await Promise.all(
      candidateFiles.map(async (setupPath): Promise<{ descriptor: ProfileDescriptor } | { skipped: SkippedProfileFile }> => {
        const segments = setupPath.split(/[/\\]/);
        const filename = segments.pop() || '';
        const parentDir = segments.pop() || '';
        const bareFilename = filename.replace(/\.(jsonc?|json5)$/i, '');
        // For extracted zip bundles (e.g. Setups/my-desktop/manifest.jsonc),
        // use the parent directory name as the profile ID instead of "manifest"
        const dirBasename = directory.split(/[/\\]/).pop() || '';
        const isNestedInSubdir = parentDir !== '' && parentDir.toLowerCase() !== dirBasename.toLowerCase();
        // A save file keeps its ending in its name, so that it is never the name of a setup file beside it.
        const isSaveFile = isBundlePath(filename);
        const id = isSaveFile ? filename : isNestedInSubdir ? parentDir : bareFilename;
        const metaPath = getMetaPath(setupPath);
        
        const entry = byPath.get(setupPath);
        if (entry?.availability === 'online-only') {
          // Online-only placeholders are listed by name without opening them.
          return { descriptor: { id, setupPath, metaPath, label: oneLine(filename), availability: 'online-only' } };
        }

        if (isSaveFile) {
          const save = entry ?? { path: setupPath, availability: 'local', metadataAvailable: false };
          saves.push(save);
          const kept = keptAnswer(save);
          const problem = kept && problemIn(kept);
          return { descriptor: { id, setupPath, metaPath, label: oneLine(id), ...(problem ? { problem } : {}), ...timeOf(entry) } };
        }

        // Validate against profile contract
        const validation = await validateProfile(setupPath);
        if (!validation.valid) {
          const reason = validation.errors
            ?.map((error) => error.message)
            .filter(Boolean)
            .join('; ');
          return { skipped: { path: setupPath, reason: reason || 'Not a valid Endstate profile' } };
        }

        // Load metadata for display name
        const metadata = entry?.metadataAvailable ? await readProfileMetadata(setupPath) : null;
        const displayName = metadata?.displayName;
        
        const descriptor: ProfileDescriptor = {
          id,
          setupPath,
          metaPath,
          displayName,
          label: oneLine(displayName) || oneLine(id),
          summary: validation.summary,
          ...timeOf(entry),
        };
        return { descriptor };
      })
    );

    const descriptors: ProfileDescriptor[] = [];
    const skipped: SkippedProfileFile[] = [];
    for (const result of profileResults) {
      if ('descriptor' in result) descriptors.push(result.descriptor);
      else skipped.push(result.skipped);
    }
    // Conflict copies and same-named setups in different folders stay apart.
    const counts = new Map<string, number>();
    for (const profile of descriptors) counts.set(profile.label, (counts.get(profile.label) || 0) + 1);
    for (const profile of descriptors) {
      if ((counts.get(profile.label) || 0) > 1) profile.label += ` (${oneLine(profile.setupPath.slice(directory.length).replace(/^[\\/]+/, ''))})`;
    }
    return { descriptors, skipped, saves, error: null };
  } catch (err) {
    return { descriptors: [], skipped: [], saves: [], error: backendErrorMessage(err) };
  }
}

/**
 * @deprecated Use discoverProfileDescriptors instead.
 * Legacy function for backward compatibility.
 */
export async function discoverProfiles(directory: string): Promise<ProfileDiscovery> {
  const { descriptors, skipped, saves, error, folderMissing } = await discoverProfileDescriptors(directory);
  return {
    profiles: descriptors.map(d => ({
      name: d.id,
      path: d.setupPath,
      displayName: d.label !== d.id ? d.label : d.displayName,
      ...(d.availability ? { availability: d.availability } : {}),
      ...(d.problem ? { problem: d.problem } : {}),
      ...(d.modified === undefined ? {} : { modified: d.modified }),
    })),
    skipped,
    saves,
    error,
    ...(folderMissing ? { folderMissing } : {}),
  };
}

/** Basename of a profile path, for messages. */
function fileNameOf(path: string): string {
  return path.split(/[/\\]/).pop() || path;
}

/**
 * Default UX shows no file paths, so a backend reason that repeats a path the
 * GUI itself passed gets that exact value swapped for a generic name. This is
 * an exact-value replacement of a known string, not a reading of the reason.
 */
function withoutKnownPath(reason: string, path: string, name: string): string {
  return path ? reason.split(path).join(name) : reason;
}

/**
 * Plain-language notice for a profiles folder discovery could not read. Keeps
 * the backend reason (e.g. the folder does not exist) without its path.
 */
export function describeUnreadableProfilesFolder(directory: string, reason: string): string {
  return `Couldn’t read the folder with your saves: ${withoutKnownPath(reason, directory, 'the folder')}`;
}

/**
 * Plain-language notice for files discovery left out of the profile list.
 * Names the file and the validator's reason for one file; names the files for
 * several. Returns null when nothing was left out.
 */
export function describeSkippedProfiles(skipped: readonly SkippedProfileFile[]): string | null {
  if (skipped.length === 0) return null;
  if (skipped.length === 1) {
    const [only] = skipped;
    const name = fileNameOf(only.path);
    return `${quotedName(name)} in the folder with your saves is no save that Endstate can use, so it isn’t listed (${withoutKnownPath(only.reason, only.path, name)}).`;
  }
  const names = skipped.map((file) => quotedName(fileNameOf(file.path))).join(', ');
  return `${skipped.length} files in the folder with your saves are no saves that Endstate can use, so they aren’t listed: ${names}.`;
}
