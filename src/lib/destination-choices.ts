import { invoke, isBrowserBridgeMode } from './tauri-bridge';
import { engineSupportsCommandFlag } from './apply-capabilities';
import type { DestinationChoices, EndstateCapabilitiesData } from '@/types';

export function supportsDestinationChoices(
  capabilities: EndstateCapabilitiesData | undefined,
  command: 'apply' | 'verify',
): boolean {
  return !isBrowserBridgeMode() && engineSupportsCommandFlag(capabilities, command, '--choices');
}

export async function savedDestinationChoices(profilePath: string, apps?: DestinationChoices) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(profilePath));
  const profileKey = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return invoke<{ apps: DestinationChoices; path: string | null }>('setup_destination_choices', {
    profileKey,
    ...(apps === undefined ? {} : { apps }),
  });
}
