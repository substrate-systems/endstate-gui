/** What the engine says that it can do. Without an answer it can do nothing of this. */

import type { EndstateCapabilitiesData } from '../types';

/**
 * The engine's word for what a setup writes itself, for `--restore-filter`. A setup needs an engine that says before a
 * run what the run does, and that keeps to it.
 */
export function manifestEntriesWord(caps: EndstateCapabilitiesData | null | undefined): string {
  if (!caps) throw new Error('Endstate could not read what its engine can do. Restart the app, then try again.');
  const word = caps.features?.restoreFilter?.manifestEntries;
  const canKeepToLook = engineSupportsCommandFlag(caps, 'plan', '--show-left-out')
    && ['--show-left-out', '--expect-manifest-hash'].every((flag) => engineSupportsCommandFlag(caps, 'apply', flag));
  if (!word || !canKeepToLook) {
    throw new Error('Setting up needs a newer engine. Update the app, then try again.');
  }
  return word;
}

/** The engine sends a map of commands with their flags. The type of `commands` is looser, so only the map counts. */
export function engineSupportsCommandFlag(
  caps: EndstateCapabilitiesData | null | undefined,
  command: 'plan' | 'apply' | 'verify' | 'capture' | 'revert' | 'extract-settings',
  flag: string,
): boolean {
  if (!caps) return false;

  const commands = (caps as { commands?: unknown }).commands;
  if (commands && typeof commands === 'object' && !Array.isArray(commands)) {
    const info = (commands as Record<string, { flags?: unknown; supported?: boolean }>)[command];
    if (info?.supported !== false && Array.isArray(info?.flags) && info.flags.includes(flag)) {
      return true;
    }
  }

  return false;
}

/**
 * Why an undo preview cannot start, or null when it can. An engine whose
 * capabilities could not be read and an engine without `revert --dry-run` are
 * different problems with different next steps, and an engine without the flag
 * would run the real revert for the preview.
 */
export function undoPreviewBlock(caps: EndstateCapabilitiesData | null | undefined): string | null {
  if (!caps) {
    return 'Endstate could not read what this version supports, so nothing was changed. Restart Endstate and try again.';
  }
  if (!engineSupportsCommandFlag(caps, 'revert', '--dry-run')) {
    return 'This version of Endstate cannot preview an undo, so nothing was changed. Update Endstate and try again.';
  }
  return null;
}

/** Why this engine cannot save, and what to update, or null when it can. `isOwn`: the person chose an engine of their own. */
export function saveBlock(caps: EndstateCapabilitiesData | null | undefined, isOwn: boolean): string | null {
  if (!caps) return 'Endstate could not read what its engine can do. Restart Endstate and try again.';
  if (caps.features?.captureNames) return null;
  return isOwn
    ? 'The engine that you chose in Settings is too old for this screen. Update it, or choose the bundled one in Settings.'
    : 'The engine of Endstate is too old for this screen. Update Endstate.';
}

/**
 * Why this engine cannot take a save file, and what to update, or null when it can. A save file is one with the ending
 * `.endstate` or `.zip`: the engine reads it as its archive. `isOwn`: the person chose an engine of their own.
 */
export function saveFileBlock(caps: EndstateCapabilitiesData | null | undefined, isOwn: boolean): string | null {
  if (!caps) return 'Endstate could not read what its engine can do. Restart Endstate and try again.';
  if (caps.features?.profileArchives === true) return null;
  return isOwn
    ? 'The engine that you chose in Settings is too old for save files. Update it, or choose the bundled one in Settings.'
    : 'The engine of Endstate is too old for save files. Update Endstate.';
}
