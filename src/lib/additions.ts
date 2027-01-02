/**
 * The extensions of editors and the command-line tools that a person added (cli-json-contract.md, "What a Person Added to
 * an App"). Every rule about them is here: which have a tick, what a run asks for, how a count reads and how the rest is
 * grouped. The engine alone decides what can be installed.
 */
import type { AdditionRow, RollbackAddition, SavedAddition } from '@/types';
import { plainName } from './setup-text';
import { ownEntry } from './own-entry';

/** The name of the program that each kind belongs to. Only an editor has extensions. */
const KINDS: Record<string, { program: string; isEditor?: true }> = {
  vscode: { program: 'Visual Studio Code', isEditor: true },
  vscodium: { program: 'VSCodium', isEditor: true },
  cursor: { program: 'Cursor', isEditor: true },
  windsurf: { program: 'Windsurf', isEditor: true },
  npm: { program: 'npm' },
  pipx: { program: 'pipx' },
  uv: { program: 'uv' },
  cargo: { program: 'Cargo' },
  go: { program: 'Go' },
  dotnet: { program: '.NET' },
};

type Named = Pick<SavedAddition, 'kind' | 'name'>;

/** What `--install-added` calls it, and the `id` of its events. */
export const additionId = ({ kind, name }: Named): string => `${kind}:${name}`;
export const isExtension = ({ kind }: Pick<SavedAddition, 'kind'>): boolean => !!ownEntry(KINDS, kind)?.isEditor;
export const programOf = ({ kind }: Pick<SavedAddition, 'kind'>): string => ownEntry(KINDS, kind)?.program ?? plainName(kind);

/** "1 extension", "3 tools", "24 extensions and tools". A count of one kind has the word for that kind. */
export function countAdditions(rows: ReadonlyArray<Pick<SavedAddition, 'kind'>>): string {
  const extensions = rows.filter(isExtension).length;
  const many = (word: string) => `${rows.length} ${word}${rows.length === 1 ? '' : 's'}`;
  return extensions === rows.length ? many('extension') : extensions === 0 ? many('tool') : `${rows.length} extensions and tools`;
}

/** The same without the number. */
export const wordFor = (rows: ReadonlyArray<Pick<SavedAddition, 'kind'>>): string => countAdditions(rows).replace(/^\d+ /, '');

// ── Ticks ────────────────────────────────────────────────────────────────

export interface AdditionChoices {
  /** The switch for all of them is off. */
  off?: boolean;
  /** By `kind:name`: only what the person changed. */
  ticks: Readonly<Record<string, boolean>>;
}

/** Only these have a tick. */
const canInstall = ({ status }: Pick<AdditionRow, 'status'>): boolean => status === 'can_install';

/** Its name goes to a public shop once a run names it, and it can be a private one. So only the person sets this tick. */
export const asksShop = ({ reason }: Pick<AdditionRow, 'reason'>): boolean => reason === 'shop_not_asked';

const isTicked = (row: AdditionRow, choices: AdditionChoices | undefined): boolean => ownEntry(choices?.ticks, additionId(row)) ?? !asksShop(row);

/** One that has a tick, as the page shows it. */
export interface OfferedAddition extends AdditionRow {
  id: string;
  ticked: boolean;
}

export interface AdditionsView {
  /** Those with a tick whose app is here or comes in this run. */
  offered: OfferedAddition[];
  /** Those that this run installs. */
  chosen: OfferedAddition[];
  /** The switch for all of them. */
  on: boolean;
  /** Whether the switch has something to turn on. What nobody took yet is not in its reach. */
  canSwitch: boolean;
  /** What no run installs now, by its reason. */
  rest: AdditionGroup[];
  /** Here already. */
  present: AdditionRow[];
}

/**
 * The page for these rows. `comes` says whether the app with this id is in the run. An addition whose app the person left
 * out is not on offer, because nothing would be there to install it with.
 */
export function additionsView(rows: readonly AdditionRow[], choices: AdditionChoices | undefined, comes: (appId: string) => boolean): AdditionsView {
  const offered = rows.filter((row) => canInstall(row) && (!row.afterApp || comes(row.afterApp)))
    .map((row) => ({ ...row, id: additionId(row), ticked: isTicked(row, choices) }));
  const ticked = offered.filter((row) => row.ticked);
  // With no tick left, the switch has nothing to turn on.
  const on = !choices?.off && ticked.length > 0;
  const canSwitch = offered.some((row) => row.ticked || !asksShop(row));
  return { offered, chosen: on ? ticked : [], on, canSwitch, rest: groupsOf(rows.filter((row) => !canInstall(row))), present: rows.filter(({ status }) => status === 'present') };
}

/** The switch for all of them. Turned on with no tick left, it sets every tick of the start again. */
export const switchAdditions = (view: AdditionsView, choices: AdditionChoices | undefined, on: boolean): AdditionChoices =>
  ({ off: !on, ticks: on && !view.offered.some(({ ticked }) => ticked) ? {} : choices?.ticks ?? {} });

/** A tick of some of them. The first tick while the switch is off is a yes to these alone. */
export function tickAdditions(view: AdditionsView, choices: AdditionChoices | undefined, ids: readonly string[], ticked: boolean): AdditionChoices {
  const others = choices?.off && ticked ? Object.fromEntries(view.offered.map(({ id }) => [id, false])) : {};
  return { off: choices?.off && !ticked, ticks: { ...choices?.ticks, ...others, ...Object.fromEntries(ids.map((id) => [id, ticked])) } };
}

// ── What a run leaves ────────────────────────────────────────────────────

/** Everything that one reason leaves to the person. */
export interface AdditionGroup {
  key: string;
  rows: AdditionRow[];
  /** Why, and what to do about it. */
  says: string;
  /** Something went wrong, so it is no quiet note. */
  warns?: boolean;
}

const them = (rows: readonly unknown[]): string => (rows.length === 1 ? 'it' : 'them');
const FROM_ELSEWHERE = 'from-elsewhere';
const FAILED = 'failed';
const NOT_KNOWN = 'not-known';

type Words = { key: string; says: (rows: readonly AdditionRow[]) => string; warns?: true };
const elsewhere: Words = { key: FROM_ELSEWHERE, says: (rows) => `Endstate can’t tell that ${rows.length === 1 ? 'it came' : 'they came'} from the public shop. Install ${them(rows)} from where you had ${them(rows)}.` };
const again: Words = { key: FAILED, says: (rows) => `Could not be installed. Set up again to try ${them(rows)} once more.`, warns: true };
const unreadable: Words = { key: 'unreadable', says: (rows) => `Endstate could not read which ${rows.every(isExtension) ? 'extensions' : rows.some(isExtension) ? 'extensions and tools' : 'tools'} are here already, so it added nothing.`, warns: true };

const BY_REASON: Record<string, Words> = {
  other_source: elsewhere,
  unknown_source: elsewhere,
  no_version: elsewhere,
  not_confirmed: { key: 'not-confirmed', says: (rows) => `The public shop does not have ${them(rows)} in the saved version, so ${rows.length === 1 ? 'it' : 'they'} can be something else there. Install ${them(rows)} from where you had ${them(rows)}.` },
  unknown_kind: { key: NOT_KNOWN, says: (rows) => `This version of Endstate does not know ${them(rows)}, so it does not install ${them(rows)}.` },
  not_installed_by_endstate: { key: 'yourself', says: (rows) => `Endstate does not install ${them(rows)}. You install ${them(rows)} yourself.` },
  no_desktop_session: { key: 'desktop', says: () => 'Nobody is signed in to the desktop. Set up again from there.' },
  shop_no_answer: { key: 'no-answer', says: (rows) => `The public shop did not answer, so Endstate did not install ${them(rows)}. Set up again later.` },
  list_unreadable: unreadable,
  not_recorded: { key: 'not-recorded', says: (rows) => `Not installed, because Endstate could not write ${them(rows)} into its history. An undo would have missed ${them(rows)}.`, warns: true },
};

const BY_STATUS: Record<string, Words> = {
  by_hand: BY_REASON.not_installed_by_endstate,
  refused: { key: 'refused', says: (rows) => `${rows.length === 1 ? 'Its name has' : 'Their names have'} a form that Endstate does not accept, so it does nothing with ${them(rows)}.` },
  not_in_shop: { key: 'not-in-shop', says: (rows) => `The public shop does not have ${them(rows)} for this computer.` },
  failed: again,
};

/** These are about one program, so each program has a group. */
function aboutProgram(row: AdditionRow): Words | undefined {
  const program = programOf(row);
  if (row.status === 'waiting_for_app') return { key: `waits:${row.kind}`, says: (rows) => `${program} is not here yet. Once it is, set up again and ${rows.length === 1 ? 'it comes' : 'they come'} too.` };
  // The list was there before the run, and not after it, so the tool can have come.
  if (row.status === 'failed' && row.reason === 'list_unreadable') return { key: `not-seen:${row.kind}`, says: (rows) => `Endstate could not read the list of ${program} any more, so it can’t tell whether ${rows.length === 1 ? 'it' : 'they'} came. Set up again to find out.`, warns: true };
  return row.reason === 'no_tool' ? { key: `no-tool:${row.kind}`, says: () => `${program} is not on this computer, and this setup does not bring it.` } : undefined;
}

const wordsOf = (row: AdditionRow): Words | undefined =>
  aboutProgram(row) ?? (ownEntry(BY_STATUS, row.status) && (ownEntry(BY_REASON, row.reason) ?? ownEntry(BY_STATUS, row.status)));

/** One group for each thing that a person has to know. A row that is here, came, or was not asked for is in none. What went wrong comes first. */
export function groupsOf(rows: readonly AdditionRow[]): AdditionGroup[] {
  const groups = new Map<string, { words: Words; rows: AdditionRow[] }>();
  for (const row of rows) {
    const words = wordsOf(row);
    if (!words) continue;
    const group = groups.get(words.key);
    if (group) group.rows.push(row);
    else groups.set(words.key, { words, rows: [row] });
  }
  return [...groups.values()].map(({ words, rows: of }) => ({ key: words.key, rows: of, says: words.says(of), ...(words.warns ? { warns: true } : {}) }))
    .sort((a, b) => Number(!!b.warns) - Number(!!a.warns));
}

/** These statuses say what is left to the person also when the run did not ask. */
// nosemgrep: ep-word-set-hint-js -- statuses of the engine, not free text
const STAYS_LEFT = new Set(['by_hand', 'refused', 'waiting_for_app']);

/**
 * What became of each. The engine says `not_asked` of everything that the run did not name, so for what nobody could tick
 * the look has the reason. What the person left out is `not_asked` and nothing more.
 */
export function afterRun(looked: readonly AdditionRow[] | undefined, ran: readonly AdditionRow[] | undefined): AdditionRow[] | undefined {
  if (!ran) return undefined;
  const before = new Map((looked ?? []).map((row) => [additionId(row), row]));
  return ran.map((row) => {
    const seen = row.status === 'not_asked' ? before.get(additionId(row)) : undefined;
    return seen && STAYS_LEFT.has(seen.status) ? seen : row;
  });
}

/** The rows after a second run that asked for some of them. */
export function afterSecond(first: readonly AdditionRow[] | undefined, second: readonly AdditionRow[] | undefined): AdditionRow[] | undefined {
  if (!first || !second) return first ? [...first] : second && [...second];
  const now = new Map(second.filter(({ status }) => status !== 'not_asked').map((row) => [additionId(row), row]));
  return first.map((row) => {
    const later = now.get(additionId(row));
    // It came in the first run, so the second one finds it here.
    return !later || (row.status === 'installed' && later.status === 'present') ? row : later;
  });
}

export const cameIn = (rows: readonly AdditionRow[] | undefined): AdditionRow[] => (rows ?? []).filter(({ status }) => status === 'installed');

// ── Lists ────────────────────────────────────────────────────────────────

export interface AdditionList<Row> {
  key: string;
  title: string;
  rows: Row[];
}

/** The extensions of each editor below its name, and then every other tool in one list. */
export function listsOf<Row extends Named>(rows: readonly Row[]): AdditionList<Row>[] {
  const byName = (list: Row[]) => list.sort((a, b) => a.name.localeCompare(b.name));
  const editors = [...new Set(rows.filter(isExtension).map(({ kind }) => kind))].sort((a, b) => programOf({ kind: a }).localeCompare(programOf({ kind: b })));
  const tools = rows.filter((row) => !isExtension(row));
  return [
    ...editors.map((kind) => { const own = byName(rows.filter((row) => row.kind === kind)); return { key: kind, title: `${programOf({ kind })}: ${countAdditions(own)}`, rows: own }; }),
    ...(tools.length > 0 ? [{ key: 'tools', title: countAdditions(tools), rows: byName([...tools]) }] : []),
  ];
}

/** Its name and version, as a person reads them. */
export const additionName = ({ name, version }: Pick<SavedAddition, 'name' | 'version'>): string => [plainName(name), plainName(version)].filter(Boolean).join(' ');

/** Where it went, when that is not the usual place. Only then the engine has something to say of one that came. */
export const placeNote = (row: AdditionRow): string | undefined => {
  if (row.status !== 'installed' || !row.commandsIn) return undefined;
  return `A terminal does not find it yet. Add the folder ${plainName(row.commandsIn)} to PATH.`;
};

// ── Undo ─────────────────────────────────────────────────────────────────

const UNDONE: Record<string, string> = {
  put_back: 'It went away with another one, so Endstate installed it again',
  not_put_back: 'It went away with another one, and Endstate could not install it again',
  failed: 'Endstate could not remove it',
  left: 'It stays',
};
const LEFT_WHY: Record<string, string> = {
  another_version: 'It stays, because it has another version now than after the setup',
  no_tool: 'It stays, because the program that would remove it is not here',
};
const FAILED_WHY: Record<string, string> = {
  list_unreadable: 'Endstate could not find out whether it is gone',
  no_desktop_session: 'Endstate could not remove it, because nobody is signed in to the desktop. Undo from there',
};

interface AdditionsUndone {
  /** What a look says that the undo removes. */
  planned: RollbackAddition[];
  removed: RollbackAddition[];
  /** What stays, or came back, each with the reason. */
  others: Array<{ row: RollbackAddition; says: string; warns: boolean }>;
}

export function additionsUndone(rows: readonly RollbackAddition[] | undefined): AdditionsUndone {
  const of = (status: string) => (rows ?? []).filter((row) => row.status === status);
  return {
    planned: of('planned'), removed: of('removed'),
    others: (rows ?? []).filter(({ status }) => ownEntry(UNDONE, status)).map((row) => ({
      row, says: (row.status === 'left' && ownEntry(LEFT_WHY, row.reason)) || (row.status === 'failed' && ownEntry(FAILED_WHY, row.reason)) || UNDONE[row.status], warns: row.status === 'failed' || row.status === 'not_put_back',
    })),
  };
}
