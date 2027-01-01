import type { EndstateCapabilitiesData } from '../types';

/** Whether the engine reports a command. Only the map `commands.<name>` is trusted, as for its flags. */
export function engineHasCommand(caps: EndstateCapabilitiesData | null | undefined, command: 'scan' | 'updates' | 'install-updates' | 'saves' | 'lock' | 'unlock'): boolean {
  return commandOf(caps, command) !== null;
}

/** Whether a command of the engine takes an option. */
export function engineTakes(caps: EndstateCapabilitiesData | null | undefined, command: 'saves' | 'schedule', option: string): boolean {
  const flags = commandOf(caps, command)?.flags;
  return Array.isArray(flags) && flags.includes(option);
}

function commandOf(caps: EndstateCapabilitiesData | null | undefined, command: string): { supported?: boolean; flags?: unknown } | null {
  const commands = (caps as { commands?: unknown } | null | undefined)?.commands;
  if (!commands || typeof commands !== 'object' || Array.isArray(commands)) return null;
  const info = (commands as Record<string, { supported?: boolean; flags?: unknown } | undefined>)[command];
  return info && info.supported !== false ? info : null;
}
