/**
 * The one-time setup that some programs need before they can be installed: a package manager on Linux, and Chocolatey
 * on Windows. The engine reports it in `data.warnings` of a preview, a verify or an apply (engine
 * `docs/contracts/cli-json-contract.md`, "One-Time Backend Setup on Linux" and "One-Time Setup of Chocolatey on
 * Windows"). The state comes from the warning code alone. An engine without these codes reads as `none`, so the app then
 * sends no consent flag and shows nothing about a setup.
 */
import type { CommandWarning } from '@/types';
import { warningWords } from './engine-warnings';
import { countsIn, quotedName, withoutCounts } from './setup-text';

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

/** An app that waits for the setup, as the screen counts it. */
type Waiting = { id?: string; name?: string };

/** The engine says "programs", and everything else on the screen says "apps". A command in backticks stays as it is. */
const inOurWords = (message: string): string => message.split('`').map((part, at) => (at % 2 === 1 ? part : part.replace(/\b(\d+|the|these|this|some) program(s?)\b/gi, '$1 app$2'))).join('`');

/** What needs the setup, for `shown` apps and without a number. Windows asks for a yes, and Linux for a password. */
function whatNeedsIt({ driver }: CommandWarning, shown: number): string {
  if (driver === 'chocolatey') return `${['Something here comes', 'An app here comes'][shown] ?? 'Some apps here come'} from Chocolatey, a free service that installs apps on Windows.`;
  return `${['Something here needs', 'An app here needs'][shown] ?? 'Some apps here need'} a setup that happens once on this computer and needs the administrator password.`;
}

/**
 * What stands in the box of the setup. The engine counts the packages of the run that it looked at, and `shown` are the
 * apps that the screen counts. With another tick since that look, or with two packages for one app, those are two numbers
 * for one thing, so the sentence with the number then has words of this app without one. The rest stays, with each command.
 */
export const setupMessage = (setup: Exclude<BackendSetup, { state: 'none' }>, shown: readonly Waiting[]): string => inOurWords(messageOf(setup, shown));

function messageOf({ state, warning }: Exclude<BackendSetup, { state: 'none' }>, shown: readonly Waiting[]): string {
  if (countsIn(warning.message).every((count) => count === shown.length)) return warning.message;
  const isToCome = state === 'can-set-up' || state === 'needs-terminal';
  // The engine says why the setup ended so in the sentence with the number, and only the number goes.
  const ended = isToCome ? warning.message : warning.message
    .replace(/\b\d+ programs? (?:was|were) skipped\b/, 'the programs that need it were left out')
    .replace(/\b\d+ apps? (?:is|are) left out\b/, 'the apps that need it are left out');
  if (countsIn(ended).length === 0) return ended;
  // The question for Chocolatey speaks of the apps a second time, as one or as many.
  const message = warning.message.replace(/\b(?:this app is|these apps are) left out\b/, 'what comes from Chocolatey is left out');
  return withoutCounts(message, isToCome ? whatNeedsIt(warning, shown.length) : warningWords(warning));
}

/** The most names that the list under the engine's sentence takes. */
const NAMES_SHOWN = 8;

/**
 * The names of the apps that wait for the setup, and how many more there are. The names come from the setup and stand
 * beside a request for the rights of an administrator, so each is quoted and an entry of a list, never a part of a sentence.
 */
export function waitingPrograms(shown: readonly Waiting[]): { names: string[]; more: number } {
  const names = shown.map(({ id, name }) => quotedName(name, id)).filter(Boolean);
  return { names: names.slice(0, NAMES_SHOWN), more: Math.max(0, names.length - NAMES_SHOWN) };
}

export interface MessagePart {
  text: string;
  /** True for a command that the person can run; the engine quotes it in backticks. */
  command: boolean;
}

/**
 * A message cut at its backticks, so that each command can be copied. Unpaired backticks stay text. A pair counts only in
 * one line and outside of a quotation: what stands in quotation marks is a text that a setup wrote.
 */
export function messageParts(message: string): MessagePart[] {
  const parts: MessagePart[] = [];
  let isQuoted = false;
  for (const stretch of message.split(/([\n“”])/)) {
    if (/^[\n“”]$/.test(stretch)) isQuoted = stretch === '“';
    const pieces = stretch.split('`');
    const isPaired = !isQuoted && pieces.length % 2 === 1;
    (isPaired ? pieces : [stretch]).forEach((text, index) => {
      const command = isPaired && index % 2 === 1;
      const last = parts[parts.length - 1];
      if (!command && last && !last.command) last.text += text;
      else parts.push({ text, command });
    });
  }
  return parts.filter(part => part.text.trim() !== '');
}
