/**
 * Reads the JSON of the engine without trust in its shape.
 *
 * An answer without its lists is refused, because a renamed field would read as "nothing". One odd row
 * costs only what it does not say. Text of other programs comes out on one line and short.
 */

import { shortName } from './setup-text';

export type Fields = Record<string, unknown>;

/** The answer does not have the shape of the contract, so nothing in it may be shown as a fact. */
export class AnswerShapeError extends Error {
  constructor(where: string) {
    super(`The answer of the engine has no usable ${where}`);
    this.name = 'AnswerShapeError';
  }
}

export const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

export function fields(value: unknown, where: string): Fields {
  if (!isFields(value)) throw new AnswerShapeError(where);
  return value;
}

/** The engine writes an empty list also as `null`. A missing list is no list. */
export function rows(value: unknown, where: string): Fields[] {
  if (value === null) return [];
  if (!Array.isArray(value)) throw new AnswerShapeError(where);
  return value.map((row) => (isFields(row) ? row : {}));
}

/** The same without a refusal, for a list that the rest of the answer can do without. */
export const rowsIfAny = (value: unknown): Fields[] => (Array.isArray(value) ? rows(value, '') : []);

/** A stable word or a reference of the engine, as it is. */
export function word(from: Fields, key: string): string | undefined {
  const value = from[key];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** A text that the person reads. */
export const shown = (from: Fields, key: string): string | undefined => shortName(word(from, key)) || undefined;

export const nameOf = (row: Fields) => shortName(word(row, 'name'), word(row, 'ref')) || 'App without a name';

export const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

/** A time, or undefined when the field has none. */
export function time(from: Fields, key: string): string | undefined {
  const value = from[key];
  return isTime(value) ? value : undefined;
}

export const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** `source` and `ref` together name an app, in every answer. */
export function appKey(app: { source: string; ref: string }): string {
  return JSON.stringify([app.source, app.ref]);
}
