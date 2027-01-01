/**
 * What is known of logins in the settings of a save: where Endstate found one, where it cannot tell, and where it could
 * not look. None of it ever says that a save holds no login.
 */

import { rowsIfAny, shown, word } from './answer-shape';
import { loginKind, type KnownRow, type KnownSave, type Note } from './save-known';

export interface LoginIn {
  key: string;
  /** The app, or undefined when the engine names none. */
  name?: string;
  /** Its row in the save, when it has one. */
  row?: KnownRow;
  /** What the engine says about it, when it says more than that there is one. */
  note?: Note;
}

export interface LoginsIn {
  /** An address with a login is in the settings of these. */
  found: LoginIn[];
  /** Nobody could look into these. */
  unchecked: LoginIn[];
  /** The file still has settings of these that Endstate does not save any more. */
  earlier: LoginIn[];
  /** The other apps in whose settings people keep a login, by name. Endstate cannot tell. */
  possible: string[];
  /** So many other apps bring settings, and nothing was found in them. */
  others: number;
}

/** The settings of this module go into the file with this row. */
const brings = (row: KnownRow, module: string): boolean =>
  row.modules.includes(module) && !row.left.includes(module) && row.state === 'in' && (row.settings === 'in' || row.settings === 'part');

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

/**
 * From `privateContent` of a capture and the notes of the engine. `isOfFile`: the capture is the one of the file, so what it
 * names is in it. Before that, an app whose settings the person left out is not counted.
 */
export function loginsIn(known: KnownSave, privateContent: unknown, isOfFile = false): LoginsIn {
  const found: LoginIn[] = [];
  const possible = new Set<string>();
  const counted = new Set<string>();
  for (const one of rowsIfAny(privateContent)) {
    const module = word(one, 'moduleId');
    const owners = module ? known.rows.filter((row) => row.modules.includes(module)) : [];
    const rows = owners.filter((row) => brings(row, module!));
    if (owners.length > 0 && rows.length === 0 && !isOfFile) continue;
    for (const row of rows) if (row.kind === 'app') counted.add(row.key);
    const name = (rows.length === 1 ? rows[0].name : undefined) ?? shown(one, 'displayName') ?? module;
    if (word(one, 'reason') !== 'login_found') {
      if (name) possible.add(name);
    } else if (!found.some((login) => (name ? login.name === name : login.key === module))) {
      found.push({ key: module ?? name ?? `login ${found.length}`, name, row: rows[0] ?? owners[0] });
    }
  }
  const rowOf = (note: Note) => known.rows.find((row) => row.key === note.key);
  // Before the save, what the person left out goes into no file.
  const isIn = (note: Note) => { const row = rowOf(note); return isOfFile || !row || (row.state !== 'out' && row.settings !== 'out'); };
  const noted = (kind: ReturnType<typeof loginKind>): LoginIn[] => known.logins.filter((note) => loginKind(note) === kind && isIn(note))
    .map((note, at) => ({ key: note.key ?? `${kind} ${at}`, name: rowOf(note)?.name ?? note.name, row: rowOf(note), note }));
  for (const login of noted('found')) {
    const same = found.find((one) => (login.row ? one.row?.key === login.row.key : one.name === login.name));
    if (same) same.note ??= login.note;
    else found.push(login);
    if (login.row?.kind === 'app') counted.add(login.row.key);
  }
  for (const { name } of found) if (name) possible.delete(name);

  const withSettings = known.rows.filter((row) => row.kind === 'app' && row.state === 'in' && (row.settings === 'in' || row.settings === 'part'));
  // An engine that gives no list did not look, so Endstate cannot tell for any of them.
  if (!Array.isArray(privateContent)) for (const row of withSettings) if (!counted.has(row.key)) { counted.add(row.key); possible.add(row.name); }
  return {
    found, unchecked: noted('unchecked'), earlier: noted('earlier'),
    possible: [...possible].sort(byName),
    others: withSettings.filter((row) => !counted.has(row.key)).length,
  };
}
