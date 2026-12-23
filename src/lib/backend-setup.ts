/**
 * The one-time setup that some programs need on Linux before they can be installed, as the
 * engine reports it in `data.warnings` of a preview, a verify or an apply (engine
 * `docs/contracts/cli-json-contract.md`, "One-Time Backend Setup on Linux"). The state comes
 * from the warning code alone. An engine without these codes reads as `none`, so the app then
 * sends no consent flag and shows nothing about a setup.
 */
import type { CommandWarning } from '@/types';
import { quotedName } from './setup-text';

export type BackendSetupState =
  | 'can-set-up'
  | 'needs-terminal'
  | 'cancelled'
  | 'not-authorized'
  | 'blocked'
  | 'failed';

export type BackendSetup =
  | { state: 'none' }
  | { state: BackendSetupState; warning: CommandWarning };

/** The user's answer to the setup: `--bootstrap-backends` or `--no-bootstrap`. */
export type BackendSetupAnswer = 'consent' | 'decline';

/** Ordered: what happened to a setup outranks what it still needs. */
const CODES: ReadonlyArray<readonly [string, BackendSetupState]> = [
  ['backend_setup_blocked', 'blocked'],
  ['backend_setup_cancelled', 'cancelled'],
  ['backend_setup_not_authorized', 'not-authorized'],
  ['backend_setup_failed', 'failed'],
  ['backend_setup_manual', 'needs-terminal'],
  ['backend_setup_required', 'can-set-up'],
];

const SETUP_CODES: ReadonlySet<string> = new Set(CODES.map(([code]) => code));

export function readBackendSetup(warnings: readonly CommandWarning[] | undefined): BackendSetup {
  for (const [code, state] of CODES) {
    const warning = warnings?.find(candidate => candidate.code === code);
    if (warning) return { state, warning };
  }
  return { state: 'none' };
}

/** The other warnings of the run: the setup has its own place on the screen. */
export function withoutBackendSetup(warnings: readonly CommandWarning[] | undefined): CommandWarning[] {
  return (warnings ?? []).filter(warning => !SETUP_CODES.has(warning.code));
}

/** The most names that the list under the engine's sentence takes. */
const NAMES_SHOWN = 8;

/**
 * The names of the programs that wait for the setup, and how many more there are. Take the rows of
 * the run that sent the warning, so the names and the count in the engine's sentence cannot drift
 * apart. The names come from the setup and stand beside a request for the administrator password, so
 * each is quoted and an entry of a list, never a part of a sentence. Empty when the rows name none, as
 * for a setup for settings.
 */
export function waitingPrograms(
  rows: ReadonlyArray<{ reason?: string; name?: string; id?: string }> | undefined,
): { names: string[]; more: number } {
  const names = (rows ?? [])
    .filter(row => row.reason === 'backend_unavailable')
    .map(row => quotedName(row.name, row.id))
    .filter(Boolean);
  return { names: names.slice(0, NAMES_SHOWN), more: Math.max(0, names.length - NAMES_SHOWN) };
}

export interface MessagePart {
  text: string;
  /** True for a command that the person can run; the engine quotes it in backticks. */
  command: boolean;
}

/** A message cut at its backticks, so that each command can be copied. Unpaired backticks stay text. */
export function messageParts(message: string): MessagePart[] {
  const pieces = message.split('`');
  if (pieces.length % 2 === 0) return [{ text: message, command: false }];
  return pieces
    .map((text, index) => ({ text, command: index % 2 === 1 }))
    .filter(part => part.text.trim() !== '');
}
