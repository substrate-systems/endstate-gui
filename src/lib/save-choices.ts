/**
 * What is in the save and what is not, piece by piece: each app, the files of each settings module, and
 * each single preference. The Save screen shows this table, sends its list to the engine, and compares it
 * with the answer that wrote the file. Nothing else decides what is in the save.
 */

import { exact, readAnswer, REASONS, type Look, type Reason, type SaveAnswer, type SaveRow } from './save-model';

/**
 * What the person leaves out: the key of an app, or `groupOf` for a group of settings. A group has one choice,
 * whatever apps have it. It is in the save when it is not left out and at least one of its apps is saved, or
 * when it stands alone. Only the person changes a choice.
 */
export type LeftOut = ReadonlySet<string>;
export const groupOf = (module: string) => `settings:${module}`;
/** The files of a group that a save only keeps. The group stays in the save without them. */
export const keptOf = (module: string) => `kept:${module}`;
/** The choices for the save after one that is written: it has these files again. */
export const withKept = (leftOut: LeftOut): LeftOut => new Set([...leftOut].filter((key) => !key.startsWith(keptOf(''))));
export const put = (leftOut: LeftOut, key: string, on: boolean): LeftOut => (on ? new Set([...leftOut].filter((other) => other !== key)) : new Set([...leftOut, key]));
/** The switch for the settings of an app is for all of its groups. */
export const putSettings = (leftOut: LeftOut, row: SaveRow, on: boolean): LeftOut => row.modules.reduce((out, module) => put(out, groupOf(module), on), leftOut);

// ── The same app ─────────────────────────────────────────────────────────

/** An app of the looks since the screen opened, with every name that it had. The id of the last look comes first. */
export interface Known { key: string; ids: readonly string[]; names: readonly string[] }

/**
 * Finds the apps of a look among those that are known. It is the same app when its id is the same, or when
 * it shares a name with exactly one of them and was no app of its own. Two apps of a look are never one.
 */
export function recognise(known: readonly Known[], look: Look): { look: Look; known: readonly Known[] } {
  const apps = look.rows.filter((row) => row.kind === 'app');
  const found = new Map<SaveRow, Known>();
  const match = (isIt: (app: Known, row: SaveRow) => boolean) => {
    const candidates = apps.filter((row) => !found.has(row)).map((row) => ({ row, those: known.filter((app) => isIt(app, row)) }));
    for (const { row, those } of candidates) {
      const isOnly = those.length === 1 && candidates.every((other) => other.row === row || !other.those.includes(those[0]));
      if (isOnly && ![...found.values()].includes(those[0])) found.set(row, those[0]);
    }
  };
  const idOf = (row: SaveRow) => exact(row.excludeId);
  const ids = new Set(known.flatMap((app) => app.ids));
  match((app, row) => app.ids[0] === idOf(row));
  match((app, row) => app.ids.includes(idOf(row)));
  match((app, row) => !ids.has(idOf(row)) && row.names.some((name) => app.names.includes(name)));

  const taken = new Set(known.map((app) => app.key));
  const now = new Map(apps.map((row): [SaveRow, Known] => {
    const app = found.get(row);
    let key = app?.key ?? row.key;
    while (!app && taken.has(key)) key += '+';
    taken.add(key);
    return [row, { key, ids: [...new Set([idOf(row), ...(app?.ids ?? [])])], names: [...new Set([...row.names, ...(app?.names ?? [])])] }];
  }));
  return {
    look: { ...look, rows: look.rows.map((row) => ({ ...row, key: now.get(row)?.key ?? row.key })) },
    known: [...known.filter((app) => ![...found.values()].includes(app)), ...now.values()],
  };
}

// ── The table ────────────────────────────────────────────────────────────

export type Held = 'yes' | 'no' | 'unknown';

export interface Piece {
  key: string;
  kind: 'app' | 'files' | 'preference';
  module?: string;
  /** The rows that bring it. */
  by: readonly string[];
  /** The person wants it in the save. */
  wanted: boolean;
  /** What the look had. Absent for a piece that only the file has. */
  had?: { held: Held; files: number };
  /** What the file has. Before the save: what it will have. */
  held: Held;
  files: number;
  /** Why it is not in the file, or not all of it. */
  why: readonly Reason[];
}

export interface TableRow extends SaveRow {
  /** The person wants the row, and wants its settings or some of them. */
  on: boolean;
  settingsOn: boolean;
  /** The groups of its settings that the person left out. */
  left: readonly string[];
  /** Whether the file has the row, or an app with these settings. Before the save every row of the look is there. */
  there: boolean;
  /** Only the file has it. */
  isNew?: boolean;
}

export interface Table {
  look: Look;
  leftOut: LeftOut;
  /** The answer that wrote the file. Absent before the save. */
  file?: Look;
  rows: readonly TableRow[];
  pieces: readonly Piece[];
  /** The list for `--exclude`. */
  ids: readonly string[];
  /** The list for `--without-kept`. */
  withoutKept: readonly string[];
  /** Rows of earlier looks that a line names. */
  away: readonly SaveRow[];
  /** Left out, and not in this look: it can still be on this computer, or it is proven to be gone. */
  waiting: readonly Thing[];
  gone: readonly Thing[];
  /** Wanted, and not in this look, or not all of it. */
  lost: readonly Thing[];
  turned: readonly Turned[];
}

/** An app, or a group of settings with the row that names it. */
export interface Thing {
  row: SaveRow;
  module?: string;
  /** Some of it is here. */
  isPart?: boolean;
  /** The look proves that it is not on this computer any more. */
  isGone?: boolean;
}

/** What a look changed for the file, with things that are on this computer. The screen has to say it. */
export interface Turned {
  /** The left-out apps that have it now. With `isIn`: the rows that bring it into the save. */
  rows: readonly SaveRow[];
  /** The left-out apps that had it before. */
  from?: readonly SaveRow[];
  /** The groups that are not in the file any more, or that are in it now. */
  modules: readonly string[];
  /** These are not all the settings that the rows bring. */
  isSome?: boolean;
  /** Something else of these groups was in the save before. */
  isPart?: boolean;
  isIn?: boolean;
  /** The left-out apps in `from` are a part of the saved app in `rows` now. */
  isInside?: boolean;
}

/** A piece of the last look that had it. It stays until the person says that its loss is right. */
export interface Past extends Pick<Piece, 'key' | 'kind' | 'module' | 'files'> {
  /** The rows that brought it. */
  rows: readonly SaveRow[];
  /** Something of it could be saved. */
  held: boolean;
  /** The places that Endstate could read when it last saw this. */
  read: ReadonlySet<string>;
  /** Not in the last look: it can still be on this computer, it is proven to be gone, or the screen said so before. */
  away?: 'waiting' | 'gone' | 'told';
}

/** One look, and what is known from the looks before it. */
export interface Seen {
  look: Look;
  known: readonly Known[];
  things: readonly Past[];
  turned: readonly Turned[];
  /** Left-out apps that are not here, with the apps that they became. */
  became: readonly { app: Past; as: readonly string[] }[];
}
export const NOTHING_SEEN: Seen = { look: readAnswer({}), known: [], things: [], turned: [], became: [] };

/**
 * The newest press wins. When the person saves all that a left-out app became, this is the choice about that
 * app too, so no later look finds the older one.
 */
export function newest({ became }: Seen, before: LeftOut, now: LeftOut): LeftOut {
  const isOver = became.find(({ app, as }) => now.has(app.key) && as.every((one) => !now.has(one)) && as.some((one) => before.has(one)));
  return isOver ? newest({ became } as Seen, before, put(now, isOver.app.key, true)) : now;
}

const isApp = ({ kind }: { kind: string }) => kind === 'app';
const preferenceKey = ({ module, id }: SaveRow['preferences'][number]) => `preference:${module}/${id}`;
/** The person wants this group of settings from this row. */
export const wants = (row: TableRow, module: string) => row.on && !row.left.includes(module);
/** The person wants this piece, by the choices that they have now. */
const isWanted = ({ rows, module }: Past, leftOut: LeftOut) => !(module && leftOut.has(groupOf(module))) && rows.some((row) => !leftOut.has(row.key));
const isShared = (piece: Pick<Piece, 'why'>) => piece.why.some((reason) => reason.is === 'with');
const isUnreadable = (look: Look, module: string) => !!look.modules.get(module)?.why.some((reason) => reason.is === 'missing');

type Found = Omit<Piece, 'wanted' | 'had'>;
/** The pieces that an answer has, with the rows that bring each of them. */
function piecesOf({ rows, modules, leftAlong }: Look): Found[] {
  const files = new Map<string, string[]>();
  const preferences = new Map<string, { module: string; by: string[] }>();
  for (const row of rows) {
    for (const module of row.modules) files.set(module, [...(files.get(module) ?? []), row.key]);
    for (const one of row.preferences) { const key = preferenceKey(one); preferences.set(key, { module: one.module, by: [...new Set([...(preferences.get(key)?.by ?? []), row.key])] }); }
  }
  const withPreferences = new Set([...preferences.values()].map(({ module }) => module));
  return [
    ...rows.filter(isApp).map((row): Found => ({ key: row.key, kind: 'app', by: [row.key], held: 'yes', files: 0, why: [] })),
    ...[...files].map(([module, by]): Found => {
      const { held, files: count, why } = modules.get(module)!;
      // A module with a preference has no files, when the answer says nothing of them. So does one whose preferences left the save.
      return { key: `files:${module}`, kind: 'files', module, by, held: held === 'unknown' && (withPreferences.has(module) || leftAlong.has(module)) ? 'no' : held, files: count, why };
    }),
    ...[...preferences].map(([key, { module, by }]): Found => ({ key, kind: 'preference', module, by, held: 'yes', files: 0, why: [] })),
  ];
}
const isAbsent = (look: Look, module: string) => !!look.modules.get(module)?.why.some((reason) => reason.is === 'none');
/** A preference that could not be read, of a group without files. The answer does not say which one it is. */
const unreadKey = (module: string) => `preference:${module}/`;
/** The pieces that are on this computer, also when they cannot be read. A group can have preferences and no files. */
const hereIn = (look: Look) => new Map(piecesOf(look).flatMap((piece): Found[] => {
  const { kind, module } = piece;
  if (!module) return [piece];
  if (!look.here.has(module)) return [];
  if (kind !== 'files' || piece.held !== 'no' || look.modules.get(module)!.hasFiles) return [piece];
  return isUnreadable(look, module) ? [{ ...piece, key: unreadKey(module), kind: 'preference' }] : [];
}).map((piece) => [piece.key, piece]));

function rowOf(row: SaveRow, leftOut: LeftOut, look: Look): Pick<TableRow, 'on' | 'left' | 'settingsOn'> {
  const on = !leftOut.has(row.key);
  const left = row.modules.filter((module) => leftOut.has(groupOf(module)));
  const here = row.modules.filter((module) => look.here.has(module));
  // A switch is for what is here. When nothing is, it shows the last choice.
  const those = here.length > 0 ? here : row.modules;
  return { on, left, settingsOn: on && !(those.length > 0 && those.every((module) => left.includes(module))) };
}

/** What is in the save by the choices of the person. */
export function tableOf({ look, things, turned }: Seen, leftOut: LeftOut): Table {
  const rows = look.rows.map((row): TableRow => ({ ...row, ...rowOf(row, leftOut, look), there: true }));
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const pieces = piecesOf(look).map((piece) => ({ ...piece, wanted: piece.by.some((key) => (piece.module ? wants(byKey.get(key)!, piece.module) : byKey.get(key)!.on)) }));
  const sent = new Set(pieces.flatMap((piece) => (piece.kind === 'files' && !piece.wanted ? [piece.module!] : [])));
  const becomes = (piece: (typeof pieces)[number]): Held => {
    // Another module saved the same place. The answer does not say which, so it can be one that goes.
    if (isShared(piece)) return [...sent].some((module) => module !== piece.module) ? 'unknown' : 'yes';
    return piece.wanted ? piece.held : 'no';
  };

  const isOut = ({ key, module }: Past) => (module ? leftOut.has(groupOf(module)) && !look.here.has(module) : leftOut.has(key));
  const out = inGroups(things.filter((thing) => thing.away && isOut(thing)), look, leftOut);
  const isTold = (one: Thing) => things.every((thing) => thing.away === 'told' || (thing.module ?? thing.key) !== (one.module ?? one.row.key));
  // Two groups of one app have one name, so one line speaks of both, and its button is for both.
  const isWaiting = (one: Thing) => !one.isGone || (!!one.module && out.some((thing) => !thing.isGone && thing.module && thing.row.key === one.row.key));
  const [waiting, gone] = [out.filter(isWaiting), out.filter((thing) => !isWaiting(thing) && !isTold(thing))];
  const lost = inGroups(lostIn(look, things, leftOut), look, leftOut);
  const said = turned.flatMap((one): Turned[] => {
    const still = one.rows.filter((row) => byKey.get(row.key)!.on === !!one.isIn);
    // When one of its apps is in the save again, the group is too.
    const modules = one.modules.filter((module) => !leftOut.has(groupOf(module)) && (one.isIn || still.length === one.rows.length));
    return still.length > 0 && (modules.length > 0 || one.isInside || (one.from && !one.isIn)) ? [{ ...one, rows: still, modules }] : [];
  });
  return {
    look, leftOut, rows,
    pieces: pieces.map((piece): Piece => ({ ...piece, had: { held: piece.held, files: piece.files }, held: becomes(piece) })),
    ids: [...rows.filter((row) => isApp(row) && !row.on).map((row) => row.excludeId), ...sent],
    withoutKept: [...look.modules.values()].filter(({ id, kept }) => kept.length > 0 && !sent.has(id) && leftOut.has(keptOf(id))).map(({ id }) => id),
    away: [...new Map([...[...waiting, ...gone, ...lost].map((thing) => thing.row), ...said.flatMap((one) => (one.isIn ? one.from! : []))].map((row) => [row.key, row])).values()].filter((row) => !byKey.has(row.key)),
    waiting, gone, lost, turned: said,
  };
}

/** One thing of its pieces. A saved app names its settings, when there is one. */
function toThing(pieces: readonly Past[], leftOut: LeftOut, isPart = false): Thing {
  const [{ rows, module }] = pieces;
  return { row: rows.find((row) => !leftOut.has(row.key)) ?? rows[0], module, isPart, isGone: pieces.every(({ away }) => away === 'gone' || away === 'told') };
}

/** The apps of a look that have this app as a part of them. */
const around = (app: SaveRow, look: Look): readonly SaveRow[] => (isApp(app) ? look.rows.filter((row) => row.key !== app.key && row.names.includes(exact(app.excludeId))) : []);
/** A look has this app as a part of another one that is not left out. */
const isInAnother = (app: SaveRow, look: Look, leftOut: LeftOut) => around(app, look).some((row) => !leftOut.has(row.key));

/** The same apps are here, and no answer says any more that a preference of theirs cannot be read. So it was read, and nothing is set. */
const isUnset = (now: Look, module: string, by: readonly string[]) => !now.here.has(module) && by.length > 0 && by.every((key) => now.rows.some((row) => row.key === key));

/**
 * The wanted pieces that an answer does not have, or not all of them: of a look, and of the file. The tile of a
 * saved app names settings that a look cannot read. When the look before the file had them, they are a loss of the file.
 */
function lostIn(now: Look, things: readonly Past[], leftOut: LeftOut, before?: Look): Past[] {
  const here = hereIn(now);
  const had = before && hereIn(before);
  const isNamed = (module: string) => [...here.values()].some((piece) => piece.module === module && piece.by.some((key) => !leftOut.has(key)));
  return things.filter((thing) => isWanted(thing, leftOut) && !(thing.kind === 'app' && isInAnother(thing.rows[0], now, leftOut)) && !((here.get(thing.key)?.files ?? -1) >= thing.files)
    && !(thing.module && thing.key === unreadKey(thing.module) && (now.here.has(thing.module) || isUnset(now, thing.module, thing.rows.map((row) => row.key))))
    && !(thing.module && now.here.has(thing.module) && isUnreadable(now, thing.module) && isNamed(thing.module) && had?.get(thing.key)?.held !== 'yes'));
}
/** Each of these apps, and each group with one of these things, once. */
function inGroups(things: readonly Past[], now: Look, leftOut: LeftOut): Thing[] {
  // Files can be gone while a preference is still there, also one that cannot be read.
  const still = new Set([...hereIn(now).values()].flatMap(({ held, module }) => (held !== 'no' || (module && isAbsent(now, module) && isUnreadable(now, module)) ? [module] : [])));
  return [...new Set(things.map((thing) => thing.module ?? thing.key))].map((id) => toThing(things.filter((thing) => (thing.module ?? thing.key) === id), leftOut, still.has(id)));
}

/** The apps of a look that have a name that this one had, and that are no app of an earlier look. */
function heirsOf(app: Pick<Past, 'key' | 'rows'>, known: readonly Known[], look: Look, things: readonly Past[]): readonly SaveRow[] {
  const names = known.find(({ key }) => key === app.key)?.names ?? app.rows[0].names;
  return look.rows.filter((row) => isApp(row) && row.key !== app.key && row.names.some((name) => names.includes(name)) && !things.some((thing) => thing.key === row.key));
}

/**
 * Compares the table with the answer that wrote the file, piece by piece. `back`: the left-out things that
 * the look did not have and the file has, so nothing may be written. What the answer does not tell is not known.
 */
export function compare(table: Table, { known, things }: Pick<Seen, 'known' | 'things'>, answer: SaveAnswer): { table: Table; back: readonly Thing[] } {
  const { look, leftOut, rows, pieces, ids } = table;
  const file = recognise(known, readAnswer(answer)).look;
  const inFile = new Map(piecesOf(file).map((piece) => [piece.key, piece]));
  const written = new Map(file.rows.map((row) => [row.key, row]));
  const both = { ...file, here: new Set([...look.here, ...file.here]) };
  /** The file has it as a part of another app, or as another one. */
  const isAsAnother = (row: SaveRow) => isInAnother(row, file, leftOut) || (isApp(row) && heirsOf({ key: row.key, rows: [row] }, known, file, things).some(({ key }) => !leftOut.has(key)));
  // An app that only earlier looks had is back. Its settings stay out of the file, when the look had them only with an app that the person left out.
  const returned = new Map(file.rows.filter((row) => !leftOut.has(row.key) && !rows.some((other) => other.key === row.key)).flatMap((row): Array<[string, SaveRow]> => {
    const then = things.find((thing) => isApp(thing) && thing.key === row.key)?.rows[0];
    return then ? [[row.key, { ...then, modules: then.modules.filter((module) => ids.includes(module)) }]] : [];
  }));
  const returnedWith = ({ key, kind, module }: Pick<Piece, 'key' | 'kind' | 'module'>) =>
    [...returned].filter(([, then]) => !!module && then.modules.includes(module) && (kind === 'files' || then.preferences.some((one) => preferenceKey(one) === key))).map(([app]) => app);
  const all = [
    ...rows.filter((row) => !row.on || written.has(row.key) || !isAsAnother(row)).map((row): TableRow => {
      const more = { ...row, modules: [...new Set([...row.modules, ...(written.get(row.key)?.modules ?? [])])] };
      return { ...more, ...rowOf(more, leftOut, both), there: written.has(row.key) || (!isApp(row) && file.rows.some((other) => other.modules.includes(row.excludeId))) };
    }),
    ...file.rows.filter((row) => !rows.some((other) => other.key === row.key)).map((row): TableRow => {
      const more = { ...row, modules: [...new Set([...row.modules, ...(returned.get(row.key)?.modules ?? [])])] };
      return { ...more, ...rowOf(more, leftOut, both), there: true, isNew: true };
    }),
  ];
  const byKey = new Map(all.map((row) => [row.key, row]));
  const before = new Map(pieces.map((piece) => [piece.key, piece]));

  const compared = [...new Set([...before.keys(), ...inFile.keys()])].map((key): Piece => {
    const old = before.get(key);
    const now = inFile.get(key);
    const { kind, module } = (now ?? old)!;
    const by = [...new Set([...(old?.by ?? []), ...(now?.by ?? []), ...returnedWith({ key, kind, module })])];
    // Settings that the save had to leave out with their app, and that stand alone in the file, are no wish of the person.
    const brings = (row: TableRow | undefined) => !!row?.there && (module ? wants(row, module) : row.on) && !(row.isNew && !isApp(row) && old && !old.wanted);
    const absent = (): Held => {
      if (!old || kind === 'app' || old.wanted) return 'no';
      if (isShared(old)) return 'unknown';
      return kind === 'files' || ids.includes(module!) || file.leftAlong.has(module!) ? 'no' : 'unknown';
    };
    return {
      key, kind, module, by, wanted: by.some((other) => brings(byKey.get(other))), had: old?.had,
      held: now?.held ?? absent(), files: now?.files ?? 0,
      // A loss that the look named, and that this answer does not speak of, is still a loss.
      why: now?.why ?? (old?.had?.held === 'no' ? old.why.filter((reason) => (reason.of ?? reason) !== REASONS.setting_unreadable || !isUnset(file, module!, old.by)) : []),
    };
  });

  const groupsIn = new Set([...inFile.values()].flatMap((piece) => (piece.module && piece.held === 'yes' ? [piece.module] : [])));
  const isBack = (thing: Past) => (thing.module ? groupsIn.has(thing.module) : heirsOf(thing, known, file, things).length > 0 || isInAnother(thing.rows[0], file, leftOut));
  const back = new Map([
    ...file.rows.filter((row) => isApp(row) && leftOut.has(row.key) && !rows.some((other) => other.key === row.key)).map((row): [string, Thing] => [row.key, { row }]),
    ...things.filter((thing) => thing.away && !isWanted(thing, leftOut) && !(thing.module && look.here.has(thing.module)) && isBack(thing)).map((thing): [string, Thing] => [thing.module ?? thing.key, toThing([thing], leftOut)]),
  ]);
  // What became of its app explains the loss of an app, and never the loss of its settings.
  const without = compared.filter((piece) => piece.wanted && piece.had?.held === 'yes' && piece.held === 'no')
    .flatMap((piece) => returnedWith(piece).map((app): Past => ({ ...piece, files: piece.had!.files, rows: [byKey.get(app)!], held: true, read: look.read })));
  const lost = inGroups([...lostIn(file, things, leftOut, look).filter(({ kind, rows: [row] }) => kind !== 'app' || !isAsAnother(row)), ...without], file, leftOut);
  return {
    table: {
      ...table, file, rows: all, pieces: compared, lost, turned: [],
      away: [...new Map([...table.away, ...lost.map((thing) => thing.row)].map((row) => [row.key, row])).values()].filter((row) => !byKey.has(row.key)),
    },
    back: [...back.values()],
  };
}

// ── The next look ────────────────────────────────────────────────────────

/** Whether a look without this thing proves that it is not on the computer. */
function isProvenGone({ kind, rows, module, read }: Past, now: Look, isSure: boolean): boolean {
  // The engine reads a preference only for some of the apps with these settings, and it does not say for which.
  if (kind === 'preference') return false;
  if (module) return isAbsent(now, module);
  if (!isSure || ![...read].every((place) => now.read.has(place))) return false;
  const [row] = rows;
  const names = [row.name, row.package ?? '', row.excludeId, ...row.names];
  // When two packages have the name of an entry in the list of installed programs, the engine does not name the entry.
  if (!row.package && now.rows.filter((other) => isApp(other) && other.name === row.name).length > 1) return false;
  return !names.some((name) => now.namesElsewhere.has(name.toLowerCase())) && !now.rows.some((other) => other.names.some((name) => row.names.includes(name)));
}

/**
 * What a new look means for the file. It changes no choice: only an app that is here as another one, or as
 * two, has its choice there too. What the file would have had before the look and would not have now, or the
 * other way round, is in what this gives back, so that the screen says it.
 */
export function nextLook(before: Seen, choices: LeftOut, answer: SaveAnswer, isSure: (look: Look) => boolean): { seen: Seen; leftOut: LeftOut } {
  const { look, known } = recognise(before.known, readAnswer(answer));
  const here = hereIn(look);
  const rowOfKey = new Map(look.rows.map((row) => [row.key, row]));
  const sure = isSure(look);
  let leftOut = choices;
  const turned = new Map<string, Turned>();
  const turn = (rows: readonly SaveRow[], isIn: boolean, module?: string, from?: readonly SaveRow[]) => {
    const id = JSON.stringify([isIn, rows.map((row) => row.key)]);
    const same = turned.get(id);
    turned.set(id, { rows, isIn, modules: [...new Set([...(same?.modules ?? []), ...(module ? [module] : [])])], from: from || same?.from ? [...new Map([...(same?.from ?? []), ...(from ?? [])].map((row) => [row.key, row])).values()] : undefined });
  };

  const old = new Map(before.things.map((thing) => [thing.key, thing]));
  // An app that is here as others, or as a part of another. What was left out stays so in each app that it became.
  const replaced = new Set<string>();
  // One that is here as another app can have a second part that only this look shows.
  const became = new Map(before.became.filter(({ app }) => !here.has(app.key)).map((one) => [one.app.key, one]));
  const withHeirs = [...before.things.filter(isApp), ...[...became.values()].map(({ app }) => app)].map((thing) => ({ thing, isOut: !isWanted(thing, choices), heirs: heirsOf(thing, known, look, before.things) }));
  for (const { thing, heirs } of withHeirs.filter((one) => one.isOut && one.heirs.length > 0)) {
    leftOut = heirs.reduce((out, row) => put(out, row.key, false), leftOut);
    turn(heirs, false, undefined, thing.rows);
  }
  for (const { thing, isOut, heirs } of withHeirs) {
    if (here.has(thing.key)) continue;
    // What a wanted app became can be left out by another choice. Then a line has to say it.
    const out = heirs.filter((row) => leftOut.has(row.key));
    if (out.length > 0 && ![...turned.values()].some((one) => out.every((row) => one.rows.includes(row)))) turn(out, false, undefined, thing.rows);
    const others = around(thing.rows[0], look);
    if (heirs.length > 0 || (isOut ? others.length > 0 : isInAnother(thing.rows[0], look, choices))) replaced.add(thing.key);
    // Its choice is not one for the app that has it now. The file has it when that one is saved, so a line has to say it.
    if (isOut && old.has(thing.key) && heirs.length === 0 && others.length > 0) turned.set(thing.key, { rows: others, from: thing.rows, modules: [], isIn: true, isInside: true });
    if (heirs.length > 0 && isOut) became.set(thing.key, { app: thing, as: [...(became.get(thing.key)?.as ?? []), ...heirs.map((row) => row.key)] });
  }

  // The last file had it as a part of a saved app, and now it stands alone again. The person left it out, so it is not in the file any more.
  for (const row of look.rows) if (leftOut.has(row.key) && !old.has(row.key) && isInAnother(row, before.look, choices)) turn([row], false, undefined, [row]);

  const waiting = new Set(tableOf(before, choices).waiting.map(({ module, row }) => module ?? row.key));
  const things = before.things.filter((thing) => !here.has(thing.key) && !replaced.has(thing.key))
    .map((thing): Past => {
      const isSaid = thing.away === 'told' || (thing.away === 'gone' && !waiting.has(thing.module ?? thing.key));
      const isGone = isProvenGone(thing, look, sure);
      // What the person left out and knows to be gone is not said again. A loss keeps its line, so its reason has to be true now.
      return { ...thing, away: isSaid && (isGone || !isWanted(thing, choices)) ? 'told' : isGone ? 'gone' : 'waiting' };
    });
  const changed = new Set<string>();
  for (const { key, kind, module, by, held, files } of here.values()) {
    const rows = by.map((one) => rowOfKey.get(one)!);
    const now: Past = { key, kind, module, rows, files, held: held !== 'no', read: look.read };
    const then = old.get(key);
    if (!then || !module) { things.push(now); continue; }
    const [was, is] = [isWanted(then, choices), isWanted(now, leftOut)];
    if (!was && is && !now.held && isUnreadable(look, module)) {
      // They are not in the file yet. The screen says it when they are.
      things.push({ ...then, away: undefined });
      continue;
    }
    things.push(was && is ? { ...now, held: now.held || then.held, files: Math.max(files, then.files) } : now);
    if (was === is || !(is ? now : then).held) continue;
    changed.add(key);
    turn(is ? rows.filter((row) => !leftOut.has(row.key)) : rows, is, module, is ? then.rows : undefined);
  }
  const having = [...here.values()].filter((piece) => piece.module && piece.held !== 'no');
  const isInNow = (piece: Found) => !leftOut.has(groupOf(piece.module!)) && piece.by.some((key) => !leftOut.has(key));
  const withRest = (one: Turned): Turned => {
    // Beside what came in: the settings that did not come in now. Beside what left: those that are still in.
    const others = having.filter((piece) => (one.isIn ? !changed.has(piece.key) : isInNow(piece)));
    return {
      ...one, isPart: others.some((piece) => one.modules.includes(piece.module!)),
      isSome: others.some((piece) => one.rows.some((row) => piece.by.includes(row.key))),
    };
  };
  return { seen: { look, known, things, turned: [...turned.values()].map(withRest), became: [...became.values()] }, leftOut };
}

/** The person takes back the choice for what waits. They want it from now on, and it is not here. */
export const forget = (table: Table): LeftOut => toName(table.waiting).reduce((out, { row, module }) => put(out, module ? groupOf(module) : row.key, true), table.leftOut);

/** The person says that it is right that these things are not here. */
export function accept(seen: Seen, leftOut: LeftOut): Seen {
  const here = hereIn(seen.look);
  const lost = new Set(lostIn(seen.look, seen.things, leftOut));
  return { ...seen, things: seen.things.flatMap((thing) => (!lost.has(thing) ? [thing] : here.has(thing.key) ? [{ ...thing, files: here.get(thing.key)!.files }] : [])) };
}

/** The things to name: settings of an app that is named itself are not named again. */
export const toName = (things: readonly Thing[]): readonly Thing[] => things.filter((thing) => !(thing.module && things.some((other) => !other.module && other.row.key === thing.row.key)));
