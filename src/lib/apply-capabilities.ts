/**
 * Capability gating for the per-app setup picker.
 *
 * The picker ships dark and only activates when the engine advertises
 * `apply --only` (app-subset selection; engine OpenSpec change
 * `apply-app-subset`). The predicate defaults to the safe/off answer when
 * inputs are missing, so against older engines the preview renders exactly
 * as before.
 */

import type { EndstateCapabilitiesData } from '../types';

/**
 * Whether the engine advertises `apply --only` (per-app subset selection).
 *
 * Defaults to FALSE when unknown. Detection follows the same defensive shape
 * probing as `engineSupportsIfChanged`: the GUI's `commands` type is loose
 * (string[]); the real engine emits a map of `commands.<cmd>.flags`, so only
 * the map shape is trusted.
 */
export function engineSupportsApplyOnly(
  caps: EndstateCapabilitiesData | null | undefined,
): boolean {
  return engineSupportsCommandFlag(caps, 'apply', '--only');
}

/** Whether the engine accepts explicit per-capture restore targets on apply. */
export function engineSupportsApplyRestoreTarget(
  caps: EndstateCapabilitiesData | null | undefined,
): boolean {
  return engineSupportsCommandFlag(caps, 'apply', '--restore-target');
}

/**
 * The engine's word that adds the files of no app's settings to a restore
 * filter, or undefined for an engine that restores them whatever the filter is.
 */
export function manifestEntriesWord(
  caps: EndstateCapabilitiesData | null | undefined,
): string | undefined {
  return caps?.features?.restoreFilter?.manifestEntries || undefined;
}

export function engineSupportsCommandFlag(
  caps: EndstateCapabilitiesData | null | undefined,
  command: 'apply' | 'verify' | 'capture' | 'revert',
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
