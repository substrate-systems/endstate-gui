/** One question to the engine and its answer, for the commands that "Manage this computer" uses. */

import type { AppSettings } from '../settings';
import { AnswerShapeError, isFields, isTime, nameOf, time, word } from './answer-shape';
import { runEngineStreaming } from './engine';
import { adviceText, oneLine } from './setup-text';
import type { ParseOptions, StreamingEvent, WaitingEvent } from './streaming-events';

/** The installer of an app that has run for so long that the engine starts nothing else. */
export interface LongInstaller {
  source?: string;
  name: string;
  since?: string;
}

/** What a command waits for: another run of Endstate, and the app whose installer runs when the engine names it. */
export interface Wait {
  app?: { source: string; ref: string };
  since?: string;
}

export function waitOf({ items, since }: WaitingEvent): Wait {
  const [item] = items ?? [];
  return { app: item && { source: item.driver, ref: item.id }, since: isTime(since) ? since : undefined };
}

/** The engine answered that it could not do it, with a sentence for the person. */
export class EngineSaidNo extends Error {
  constructor(readonly code: string, message: string, readonly installer?: LongInstaller, readonly remedy?: string, /** What stopped it, in the words of the system or of a check. */ readonly cause?: string) {
    super(message);
    this.name = 'EngineSaidNo';
  }
}

export async function askEngine<T>(
  settings: AppSettings, command: string, args: string[], parse: (data: unknown) => T, onEvent: (event: StreamingEvent) => void = () => {}, options?: ParseOptions,
): Promise<T> {
  const { envelope } = await runEngineStreaming<unknown>(settings, command, args, () => {}, { ...options, enableNdjsonEvents: true, onNdjsonEvent: onEvent });
  if (!envelope) throw new Error(`No answer from ${command}`);
  if (!envelope.success) {
    const { code = '', message, detail, remediation } = (envelope.error ?? {}) as { code?: string; message?: string; detail?: unknown; remediation?: unknown };
    if (!message) throw new Error(`No reason from ${command}`);
    const installer = code === 'INSTALLER_RUNNING' && isFields(detail) ? { source: word(detail, 'source'), name: nameOf(detail), since: time(detail, 'since') } : undefined;
    throw new EngineSaidNo(code, message, installer, typeof remediation === 'string' ? oneLine(remediation) || undefined : undefined,
      isFields(detail) ? word(detail, 'error') : undefined);
  }
  return parse(envelope.data);
}

/** The engine has one message for a disk that is full and for a new save that its own check refused. This is true for both. */
export const NOT_FINISHED = 'Endstate could not finish its copy of the save';

/** The sentence for the person about an error of `askEngine`. */
export function messageOf(err: unknown): string {
  if (err instanceof EngineSaidNo && err.code === 'MANIFEST_WRITE_FAILED') return `${NOT_FINISHED}.`;
  if (err instanceof EngineSaidNo) return oneLine(err.message);
  console.error('[engine]', err);
  return err instanceof AnswerShapeError ? 'Endstate cannot read the answer of its engine.' : 'The engine gave no answer.';
}

/** What went wrong, for the screen. */
export interface Problem {
  message: string;
  installer?: LongInstaller;
  /** What to do next, in the words of the engine. Never a command to type. */
  remedy?: string;
  /** What stopped it. A line for this stands after the remedy. */
  cause?: string;
}

export const problemOf = (err: unknown): Problem => ({ message: messageOf(err), ...(err instanceof EngineSaidNo && { installer: err.installer, remedy: adviceText(err.remedy), ...(err.code === 'MANIFEST_WRITE_FAILED' && { cause: oneLine(err.cause) || undefined }) }) });

/** Why the engine could not do it, what to do next, and what stopped it. */
export const problemText = ({ message, remedy, cause }: Problem): string => [message, remedy, cause && `The cause: ${cause.replace(/\.$/, '')}.`].filter(Boolean).join(' ');
