/**
 * What the app asks the engine about a save file: a file with the ending `.endstate` or `.zip`. The app does not read
 * such a file. It gives the path to the engine and takes the answer.
 */

import type { ValidationResult } from '../file-discovery';
import type { AppSettings } from '../settings';
import type { EndstateCapabilitiesData, EndstateEnvelope } from '../types';
import { AnswerShapeError, isFields, word } from './answer-shape';
import { saveFileBlock } from './apply-capabilities';
import { messageOf } from './ask-engine';
import { SaveRefused } from './dropped-profile-import';
import { runEndstateOnce } from './engine-exec';

/** The engine's part in a save file, for the import and for the list. */
export interface SaveFileEngineAnswers {
  /** Why this engine cannot take a save file, as a sentence for the person, or null when it can. */
  block: string | null;
  /** `profile inspect` of the file. It rejects with a {@link SaveRefused} when the engine does not take the file. */
  inspect: (path: string) => Promise<void>;
  /** `profile validate` of the file. It rejects when the engine said neither yes nor no. */
  validate: (path: string) => Promise<ValidationResult>;
}

type Asked = { data: unknown } | { refusal: { code: string; message: string; advice?: string } } | { failure: string };

async function ask(settings: AppSettings, question: 'inspect' | 'validate', path: string): Promise<Asked> {
  const result = await runEndstateOnce<EndstateEnvelope<unknown>>(settings, 'profile', [question, path]);
  if (result.success) return { data: result.envelope.data };
  const error: unknown = result.envelope?.error;
  const message = isFields(error) ? word(error, 'message') : undefined;
  if (isFields(error) && message) return { refusal: { code: word(error, 'code') ?? '', message, advice: word(error, 'remediation') } };
  return { failure: result.error.message };
}

export function saveFileEngine(settings: AppSettings, capabilities: EndstateCapabilitiesData | null | undefined): SaveFileEngineAnswers {
  return {
    block: saveFileBlock(capabilities, settings.engineMode === 'path'),
    inspect: async (path) => {
      const answer = await ask(settings, 'inspect', path);
      if ('refusal' in answer) throw new SaveRefused(answer.refusal.message, answer.refusal.advice);
      // Without the engine's own message, the words are the app's, as on a row of the list.
      if ('failure' in answer) throw new Error(messageOf(new Error(answer.failure)));
    },
    validate: async (path) => {
      const answer = await ask(settings, 'validate', path);
      if ('refusal' in answer) return { valid: false, errors: [{ code: answer.refusal.code, message: answer.refusal.message }] };
      if ('failure' in answer) throw new Error(answer.failure);
      const { data } = answer;
      if (!isFields(data) || typeof data.valid !== 'boolean') throw new AnswerShapeError('yes or no');
      const errors = (Array.isArray(data.errors) ? data.errors : []).flatMap((error: unknown) => {
        const message = isFields(error) ? word(error, 'message') : undefined;
        return isFields(error) && message ? [{ code: word(error, 'code') ?? '', message }] : [];
      });
      // A no without a reason gives the row nothing to say.
      if (!data.valid && errors.length === 0) throw new AnswerShapeError('reason');
      return { valid: data.valid, errors };
    },
  };
}
