/**
 * The answers of `saves list`, `saves refresh`, `saves undo` and `saves keep`.
 *
 * A row without its fields stays a row. A missing `canUndo` or `canGoBack` means no, because nobody may offer
 * what the engine did not allow.
 */

import { appKey, AnswerShapeError, fields, isCount, isFields, nameOf, rows, rowsIfAny, shown, time, word, type Fields } from './answer-shape';
import { parseSources, type SourceAnswer } from './manage-answer';
import { shortName } from './setup-text';

/** An app that changed between two saves, or between a save and this computer. */
export interface SaveChange {
  key: string;
  name: string;
  /** `new`, `moved` or `gone`. An app that waits has `may_be_left_out`. Going back also has `left_out`, `held` and `not_held`. */
  change: string;
  from?: string;
  to?: string;
  /** Why the change waits, for a change that is not in the save. */
  reason?: string;
  /** For an app that waits: the program that the person left out, which it can be. */
  mayBe?: string;
  /** Who made that program. */
  madeBy?: string;
}

export interface KeptSettings {
  name: string;
  /** Whether an earlier save still has them. */
  savedBefore: boolean;
}

/** What a save by hand could not read. */
export interface NotRead {
  sources: SourceAnswer[];
  apps: number;
  settings: KeptSettings[];
  /** The names that only the file of the person has, and not the copy of the engine. */
  notKept: string[];
}

export interface SaveEntry {
  id: string;
  /** `by_hand`, `update`, `answer` or `automatic`. */
  kind: string;
  madeAt?: string;
  /** Whether an earlier save came before this one. */
  hasEarlier?: boolean;
  apps?: number;
  changes: SaveChange[];
  answers: SaveChange[];
  notRead?: NotRead;
  current: boolean;
  canUndo: boolean;
  canGoBack: boolean;
  undoneAt?: string;
  /** The file that the person made, when the engine knows it. */
  file?: string;
}

export interface SavesList {
  newest?: { id: string; file: string };
  /** The last state that the person made or answered. */
  compareWith?: { file: string };
  /** The changes that are in the newest save and that the person has not answered. */
  unanswered: SaveChange[];
  /** Newest first. */
  history: SaveEntry[];
}

export interface RefreshAnswer {
  /** `saved`, `unchanged`, `switched_off`, `no_save` or `computer_unknown`. */
  status: string;
  save?: SaveEntry;
  notSaved: SaveChange[];
}

export interface UndoAnswer {
  changes: SaveChange[];
  settings: string[];
}

export interface Kept {
  saved: boolean;
  /** False when a later save stays the newest one, and this one is only kept. */
  newest: boolean;
  notRead?: NotRead;
  /** The apps that are not in this save because each can be a program that the person left out. */
  waiting: SaveChange[];
  startedOver: boolean;
}

function parseChange(row: Fields): SaveChange {
  const app = { source: word(row, 'source') ?? '', ref: word(row, 'ref') ?? '' };
  return {
    key: appKey(app), name: nameOf(row), change: word(row, 'change') ?? '',
    from: shown(row, 'from'), to: shown(row, 'to'), reason: word(row, 'reason'),
    ...(word(row, 'change') === 'may_be_left_out' ? { mayBe: shown(row, 'title'), madeBy: shown(row, 'publisher') } : {}),
  };
}

const changes = (value: unknown) => rowsIfAny(value).map(parseChange);

const settingsName = (row: Fields) => shortName(word(row, 'name'), word(row, 'module')) || 'Settings without a name';

function parseNotRead(value: unknown): NotRead | undefined {
  if (!isFields(value)) return undefined;
  return {
    sources: parseSources(rowsIfAny(value.sources)),
    apps: rowsIfAny(value.apps).length,
    settings: rowsIfAny(value.settings).map((row) => ({ name: settingsName(row), savedBefore: word(row, 'savedIn') !== undefined })),
    notKept: rowsIfAny(value.notKept).map(nameOf),
  };
}

function parseEntry(row: Fields): SaveEntry {
  const places = rowsIfAny(row.places);
  const file = places.find((place) => word(place, 'place') === 'file');
  return {
    id: word(row, 'id') ?? '',
    kind: word(row, 'kind') ?? '',
    madeAt: time(row, 'madeAt'),
    hasEarlier: word(row, 'basedOn') !== undefined,
    apps: isCount(row.apps) ? row.apps : undefined,
    changes: changes(row.changes),
    answers: changes(row.answers),
    notRead: parseNotRead(row.notChecked),
    current: row.current === true,
    canUndo: row.canUndo === true && !!word(row, 'id'),
    canGoBack: row.canGoBack === true && !!word(row, 'id'),
    undoneAt: time(row, 'undoneAt'),
    file: file && word(file, 'file'),
  };
}

export function parseSavesList(data: unknown): SavesList {
  const answer = fields(data, 'data');
  const history = rows(answer.history, 'history').map(parseEntry);
  const newest = isFields(answer.newest) ? answer.newest : undefined;
  const compareWith = isFields(answer.compareWith) ? answer.compareWith : undefined;
  const fileOf = (from: Fields, where: string) => {
    const file = word(from, 'file');
    if (!file) throw new AnswerShapeError(where);
    return file;
  };
  return {
    newest: newest && { id: word(newest, 'id') ?? '', file: fileOf(newest, 'newest.file') },
    compareWith: compareWith && { file: fileOf(compareWith, 'compareWith.file') },
    unanswered: changes(answer.unanswered),
    history,
  };
}

export function parseRefresh(data: unknown): RefreshAnswer {
  const answer = fields(data, 'data');
  const status = word(answer, 'status');
  if (!status) throw new AnswerShapeError('status');
  return { status, save: isFields(answer.save) ? parseEntry(answer.save) : undefined, notSaved: changes(answer.notSaved) };
}

/** `dryRun` is what the app asked for. An answer about the other kind of command is refused. */
export function parseUndo(data: unknown, dryRun: boolean): UndoAnswer {
  const answer = fields(data, 'data');
  if ((answer.dryRun === true) !== dryRun) throw new AnswerShapeError('dryRun');
  return {
    changes: (dryRun ? rows(answer.changes, 'changes') : rowsIfAny(answer.changes)).map(parseChange),
    settings: (dryRun ? rows(answer.settings, 'settings') : rowsIfAny(answer.settings)).map(settingsName),
  };
}

/** What became of the copy that the engine keeps of a save by hand. Only a failed one has a `status` that is not `saved`. */
export function parseKept(data: unknown): Kept {
  const kept = fields(fields(data, 'data').kept, 'kept');
  const status = word(kept, 'status');
  if (!status && !word(kept, 'id')) throw new AnswerShapeError('kept.id');
  return {
    saved: (status ?? 'saved') === 'saved',
    newest: kept.newest !== false,
    notRead: parseNotRead(kept.notChecked),
    waiting: changes(kept.notSaved),
    startedOver: kept.startedOver === true,
  };
}
