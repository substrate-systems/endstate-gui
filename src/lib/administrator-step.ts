/**
 * A program that only the package manager of the system can install, with the administrator password. Endstate never
 * asks for that password and runs nothing here: the person gets the step, and does it.
 */
import type { ApplyAction } from '@/types';
import { knownReason } from './setup-reasons';
import { quotedName } from './setup-text';

/** The engine's name for a package manager that can take a line, and how that line starts. */
const INSTALL = new Map([['dnf5', 'sudo dnf install'], ['apt', 'sudo apt install']]);

/** A package name goes into a line for a terminal only when no character in it can mean anything else there. */
const PLAIN_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

/** The kind of installer that the engine names for such a program in its suggestions. */
export const needsAdministrator = (install: { driver?: string } | undefined): boolean => install?.driver === 'packagekit';

/** What the engine says of a system package, and not of the question that led to it. */
export const isSystemPackageReason = (code: string | undefined): boolean => !!code?.startsWith('native_');

const codeOf = ({ mapping, reason }: ApplyAction): string | undefined => mapping?.reason ?? reason ?? undefined;

/** The program can come, and only the person can bring it. */
export function waitsForAdministrator(action: ApplyAction): boolean {
  const code = codeOf(action);
  if (action.status !== 'skipped') return false;
  return code === 'native_preview_required' || code === 'native_approval_unavailable' || (code === 'native_unknown' && !!action.mapping?.native?.package);
}

/**
 * The line that installs it. Undefined without a manager and a package that the engine names and that this app knows to
 * be safe, and when another package is in the way, because the plain line fails then.
 */
function commandOf({ mapping }: ApplyAction): string | undefined {
  const { transport, package: name = '', replaces } = mapping?.native ?? {};
  const install = INSTALL.get(transport ?? '');
  // To apt, a minus after a name means "remove it". Either one can read a name with its own ending as a file.
  if (!install || !PLAIN_NAME.test(name) || /(?:-|\.deb|\.rpm)$/i.test(name) || replaces?.length) return undefined;
  return `${install} ${name}`;
}

export interface AdministratorStep {
  /** Why it waits, and what the person does. A command, when there is one, comes right after it. */
  text: string;
  command?: string;
}

const CHECK = 'After that, press “Check again”.';

/** The row has the name of the app in the setup, so the program that the person chose for it is named here. */
function chosenOf({ mapping }: ApplyAction): string {
  const { alternative, suggestions } = mapping ?? {};
  return quotedName(alternative && suggestions?.find(({ id }) => id === alternative)?.name, alternative);
}

export function administratorStep(action: ApplyAction): AdministratorStep | undefined {
  if (!waitsForAdministrator(action)) return undefined;
  const chosen = chosenOf(action);
  const command = commandOf(action);
  const name = quotedName(action.mapping?.native?.package);
  return {
    text: [
      chosen && `You chose ${chosen}.`,
      knownReason(codeOf(action)),
      command ? `Copy this line into a terminal. It installs the package ${name}.` : [name && `Its package is called ${name}.`, 'Install it with the software centre of this system.'].filter(Boolean).join(' '),
      CHECK,
    ].filter(Boolean).join(' '),
    ...(command ? { command } : {}),
  };
}

/**
 * One line above or below the apps, about those that wait for the administrator. During a run the step comes with the
 * result, so that two installers never work at once.
 */
export function administratorNews(rows: ReadonlyArray<{ name: string; action: ApplyAction; group?: string }>, isRunning = false): string | undefined {
  // What the person left out waits for nobody.
  const waiting = rows.filter(({ action, group }) => group !== 'out' && waitsForAdministrator(action));
  if (waiting.length === 0) return undefined;
  const [{ name, action }] = waiting;
  return waiting.length === 1
    ? `${chosenOf(action) || quotedName(name)} needs the administrator password. ${isRunning ? 'You install it yourself after this setup, and Endstate shows you how.' : `Press ${quotedName(name)} to see how you install it.`}`
    : `${waiting.length} apps need the administrator password. ${isRunning ? 'You install them yourself after this setup, and Endstate shows you how.' : 'Press one to see how you install it.'}`;
}
