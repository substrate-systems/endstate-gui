import { invoke, isBrowserBridgeMode } from './tauri-bridge';
import { openedFolderOf } from './opened-saves';
import { engineSupportsCommandFlag } from './apply-capabilities';
import type { DestinationChoice, DestinationChoices, EndstateCapabilitiesData } from '@/types';

export function supportsDestinationChoices(
  capabilities: EndstateCapabilitiesData | undefined,
  command: 'apply' | 'verify',
): boolean {
  return !isBrowserBridgeMode() && engineSupportsCommandFlag(capabilities, command, '--choices');
}

export async function savedDestinationChoices(profilePath: string, apps?: DestinationChoices) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(profilePath));
  const profileKey = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  // The choices for a save with a password lie in its folder, and go with it.
  const openedFolder = openedFolderOf(profilePath);
  return invoke<{ apps: DestinationChoices; path: string | null }>('setup_destination_choices', {
    profileKey,
    ...(openedFolder && { openedFolder }),
    ...(apps === undefined ? {} : { apps }),
  });
}

type ChoiceScope = 'app' | 'device';

/**
 * One source ID carries an app choice and a playback device. The engine accepts
 * a device with the lossy and non-free approvals but not with a skip or an
 * alternative, so changing one control must keep the others it can coexist with.
 */
export function mergeDestinationChoice(
  existing: DestinationChoice | undefined,
  next: DestinationChoice | null,
  scope: ChoiceScope,
): DestinationChoice | null {
  const device = existing && 'playbackDevice' in existing ? existing.playbackDevice : undefined;
  const consent = {
    ...(existing && 'allowLossy' in existing && existing.allowLossy ? { allowLossy: true as const } : {}),
    ...(existing && 'allowUnfree' in existing && existing.allowUnfree ? { allowUnfree: true as const } : {}),
  };
  if (scope === 'device') {
    const chosen = next && 'playbackDevice' in next ? next.playbackDevice : undefined;
    if (chosen) return { ...consent, playbackDevice: chosen };
    return Object.keys(consent).length ? (consent as DestinationChoice) : null;
  }
  if (!next) return device ? { playbackDevice: device } : null;
  if ('skip' in next || 'alternative' in next) return next;
  return device ? { ...next, playbackDevice: device } : next;
}
