/**
 * One app of a setup, as the screens show it. It holds no rule: which group an app is in, and whether
 * the person can tick it, is decided where the rows are made. The screens only count and draw.
 */

import type { BoardItem, Look } from '../board/item';
import type { LegendEntry } from '../board/parts';
import { partsLast } from '@/lib/app-part';
import { quotedName } from '@/lib/setup-text';

/** The state of an app. Each app has exactly one, before a run and after it. */
export type SetupGroup =
  | 'ready' | 'here'
  /** The look at it failed. The run gets it all the same. */
  | 'unchecked'
  /** Waits for a tick, because the setup takes it from an unusual place. */
  | 'look'
  | 'replace' | 'licence' | 'setup' | 'self' | 'behind' | 'unknown'
  /** After a run: it stayed behind, or nobody knows yet how it can come. The result has one word for both. */
  | 'absent'
  /** The person left it out. */
  | 'out'
  | 'installed' | 'failed'
  /** The person, or a window that closed by itself, said no to its installer. */
  | 'noyes'
  /** The run was to install it, and the engine did not say how that ended. */
  | 'unclear'
  /** Installed, and the computer needs a restart for it. */
  | 'restart'
  /** Its installer failed, and the app is here all the same. */
  | 'flawed';

/** One fact that a person has to be able to read before the run, in full. */
export interface SetupLine {
  label: string;
  text: string;
  /** Unusual: it is why the app waits for a tick. */
  notable?: boolean;
}

export interface SetupOption {
  id: string;
  name: string;
  icon?: string;
  what?: string;
  lose?: string;
  need?: string;
  todo?: string;
  risk?: string;
  /** The engine's whole note. */
  note?: string;
  /** The same app, not another one with the same use. */
  same?: boolean;
  /** Only a part of the app runs here. */
  part?: boolean;
  /** This computer has it already. */
  here?: boolean;
  /** To take it is to accept the licence of its maker. */
  licence?: boolean;
  /** Endstate cannot install it, because the system asks for the administrator password. */
  administrator?: boolean;
}

/** The option of every choice that leaves the app out. */
export const LEAVE_OUT = '';
/** Takes a choice back: the engine looks at the app as if nothing was chosen. */
export const TAKE_BACK = 'take-back';

export interface SetupChoice {
  /** Why there is something to choose. */
  title: string;
  options: SetupOption[];
  /** The id of an option, `LEAVE_OUT`, or null while the person has not chosen. */
  chosen: string | null;
  /** The options do not have the app itself, so the person needs a way to take the choice back. */
  canTakeBack?: true;
}

export interface SetupRow {
  key: string;
  name: string;
  icon?: string;
  maker?: string;
  /** What the app is, in one line. */
  description?: string;
  /** The description has the words of the package. */
  fromPackage?: boolean;
  what?: string;
  /** No app of a person, but a part of the system or of other programs. */
  part?: boolean;
  group: SetupGroup;
  /** The group before the person chose. In the list the app keeps its place there, whatever they tick. */
  home?: SetupGroup;
  /** More about the state, for example why the app failed. */
  word?: string;
  replacement?: { original?: string };
  less?: { text: string; reason?: string };
  lines: SetupLine[];
  /** What happens to its settings, in a few words. */
  settings?: string;
  /** Absent when the person cannot change it. */
  ticked?: boolean;
  choice?: SetupChoice;
  /** What the engine says to do, or why the app stays behind. */
  note?: string;
  /** The line for a terminal that `note` ends with. The person runs it, and Endstate never does. */
  command?: string;
  /** The person installs it as `note` says. Another look then finds it. */
  checksAgain?: boolean;
  /** Where a person gets it. */
  link?: string;
  /** No run installs it. A tick lets the run look at its place on a network. */
  looksFor?: boolean;
  /** Other apps of the setup that lead to the same package. They come with this one, or not at all. */
  also?: SetupRow[];
}

interface GroupInfo {
  title: string;
  one: string;
  many: string;
  look: Look;
  dot: LegendEntry['dot'];
}

const GROUPS: Record<SetupGroup, GroupInfo> = {
  failed: { title: 'Didn’t install', one: 'didn’t install', many: 'didn’t install', look: 'bad', dot: 'warn' },
  noyes: { title: 'Did not get your yes', one: 'did not get your yes', many: 'did not get your yes', look: 'bad', dot: 'warn' },
  unclear: { title: 'Without an answer', one: 'without an answer', many: 'without an answer', look: 'look', dot: 'warn' },
  restart: { title: 'Need a restart', one: 'needs a restart', many: 'need a restart', look: 'look', dot: 'warn' },
  flawed: { title: 'Installed with a problem', one: 'installed with a problem', many: 'installed with a problem', look: 'look', dot: 'warn' },
  installed: { title: 'Installed', one: 'installed', many: 'installed', look: 'plain', dot: 'solid' },
  ready: { title: 'Ready', one: 'ready', many: 'ready', look: 'plain', dot: 'solid' },
  unchecked: { title: 'Could not be checked', one: 'could not be checked', many: 'could not be checked', look: 'look', dot: 'warn' },
  here: { title: 'Already here', one: 'already here', many: 'already here', look: 'plain', dot: 'soft' },
  look: { title: 'To look at first', one: 'to look at first', many: 'to look at first', look: 'look', dot: 'warn' },
  replace: { title: 'Need your choice', one: 'needs your choice', many: 'need your choice', look: 'ask', dot: 'ring' },
  licence: { title: 'Licences to accept', one: 'licence to accept', many: 'licences to accept', look: 'ask', dot: 'ring' },
  setup: { title: 'Need the one-time setup', one: 'needs the one-time setup', many: 'need the one-time setup', look: 'ask', dot: 'ring' },
  self: { title: 'Get these yourself', one: 'to get yourself', many: 'to get yourself', look: 'out', dot: 'faded' },
  behind: { title: 'Stay behind', one: 'stays behind', many: 'stay behind', look: 'out', dot: 'faded' },
  unknown: { title: 'Not known yet', one: 'not known yet', many: 'not known yet', look: 'out', dot: 'faded' },
  absent: { title: 'Did not come', one: 'did not come', many: 'did not come', look: 'out', dot: 'faded' },
  out: { title: 'Left out', one: 'left out', many: 'left out', look: 'out', dot: 'faded' },
};

/** In the order of the tray, the list and the counts. */
export const GROUP_IDS = Object.keys(GROUPS) as SetupGroup[];
export const groupTitle = (group: SetupGroup): string => GROUPS[group].title;

export function countRows(rows: readonly SetupRow[]): Record<SetupGroup, number> {
  const counts = Object.fromEntries(GROUP_IDS.map((group) => [group, 0])) as Record<SetupGroup, number>;
  for (const { group } of rows) counts[group] += 1;
  return counts;
}

/** `keep`: the count that the person chose. It stays there at 0, so that a press can end the filter. */
export function legendOf(rows: readonly SetupRow[], keep: SetupGroup | null = null): LegendEntry[] {
  const counts = countRows(rows);
  return GROUP_IDS.filter((group) => counts[group] > 0 || group === keep).map((group) => ({
    id: group, count: counts[group], label: counts[group] === 1 ? GROUPS[group].one : GROUPS[group].many, dot: GROUPS[group].dot,
  }));
}

const byName = (a: SetupRow, b: SetupRow) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

export const trayOrder = (rows: readonly SetupRow[]): SetupRow[] =>
  partsLast(GROUP_IDS.flatMap((group) => rows.filter((row) => row.group === group).sort(byName)), ({ part }) => part);

export const listOrder = (rows: readonly SetupRow[]): SetupRow[] => [...rows].sort(byName);

export const appCount = (count: number): string => `${count} ${count === 1 ? 'app' : 'apps'}`;

export const replacementText = ({ replacement }: SetupRow): string | undefined =>
  replacement && (replacement.original ? `in place of ${quotedName(replacement.original)}` : 'replacement app');

export function appDifferences(rows: readonly SetupRow[]): string {
  const replacements = rows.filter(({ replacement }) => replacement).length;
  const less = rows.filter((row) => row.less).length;
  return [
    replacements > 0 && `${replacements} ${replacements === 1 ? 'replacement' : 'replacements'}`,
    less > 0 && `${less} without something the original had`,
  ].filter(Boolean).join(' · ');
}

/** What a run does besides apps, for example the settings that come along. `one`: the text is about one thing. */
export interface OtherWork { text: string; label: string; one?: boolean }

/** The apps that the run gets. The look can have failed at one: the run tries it all the same. */
export const isInRun = ({ group }: SetupRow): boolean => group === 'ready' || group === 'unchecked';
/** The apps that the run only looks for, at their place on a network. */
export const isLookedFor = ({ looksFor, ticked }: SetupRow): boolean => !!looksFor && !!ticked;

/** `isHeld`: something stands in the way of the run, and a line says what. */
export function headingOf(rows: readonly SetupRow[], other?: OtherWork, isHeld = false): string {
  const { ready, here, unchecked, out } = countRows(rows);
  // The button counts these too, so the heading says how many of its apps are not known to be ready.
  const failed = unchecked > 0 ? `, ${unchecked} could not be checked` : '';
  if (ready > 0) return `${appCount(ready)} ${ready === 1 ? 'is' : 'are'} ready to install${failed}`;
  if (other && !isHeld) return `${other.text.charAt(0).toUpperCase()}${other.text.slice(1)} ${other.one ? 'is' : 'are'} ready${failed}`;
  if (unchecked > 0) return `${appCount(unchecked)} could not be checked`;
  if (rows.length === 0) return 'This setup has no apps';
  if (out > 0) return 'Choose what to set up';
  if (here === rows.length) return 'Every app is already here';
  // With so much here, "nothing" would sound as if the setup had failed. The counts below say what is left.
  if (here * 10 >= rows.length * 9) return 'Almost every app is already here';
  return here * 2 > rows.length ? 'Most apps are already here' : 'Nothing is ready to install yet';
}

export function startLabelOf(rows: readonly SetupRow[], other?: OtherWork): string {
  const comes = rows.filter(isInRun).length;
  const looks = rows.filter(isLookedFor).length;
  return comes > 0 ? `Install ${appCount(comes)}` : other?.label ?? (looks > 0 ? `Look for ${appCount(looks)}` : 'Install');
}

const NOT_SAID_HEADING = 'Endstate did not say how this ended';

export function resultHeadingOf(rows: readonly SetupRow[]): string {
  const { installed, here, failed, noyes, unclear, restart, flawed } = countRows(rows);
  if (installed + restart + unclear + flawed === 0 && failed + noyes > 0) return 'No app was installed';
  const usable = installed + here;
  if (usable > 0) return `${appCount(usable)} ${usable === 1 ? 'is' : 'are'} ready to use`;
  if (unclear > 0) return NOT_SAID_HEADING;
  if (restart > 0) return `${appCount(restart)} ${restart === 1 ? 'needs' : 'need'} a restart`;
  return flawed > 0 ? `${appCount(flawed)} ${flawed === 1 ? 'was' : 'were'} installed with a problem` : 'The setup is finished';
}

/** What the run did not bring to an end, one sentence for each kind, in the order in which it matters. */
export function openEndsOf(rows: readonly SetupRow[], trouble?: string): string[] {
  const { failed, noyes, unclear, restart, flawed } = countRows(rows);
  return [
    failed > 0 && `${failed} didn’t install`,
    noyes > 0 && `${noyes} did not get your yes`,
    unclear > 0 && `Endstate did not say how ${appCount(unclear)} ended`,
    flawed > 0 && `${flawed} installed with a problem`,
    trouble,
    restart > 0 && `Restart the computer to finish ${appCount(restart)}`,
  ].filter((text): text is string => !!text);
}

/** What the person can still do something about. What stays behind asks nothing. */
// nosemgrep: ep-word-set-hint-js -- groups of this screen, not free text
export const LEFT: ReadonlySet<SetupGroup> = new Set(['failed', 'noyes', 'unclear', 'restart', 'flawed', 'unchecked', 'look', 'replace', 'licence', 'setup', 'self']);
/** Of these, what the run was to bring and did not, or not in full. The rest was never in it. */
// nosemgrep: ep-word-set-hint-js -- groups of this screen, not free text
export const OPEN_ENDS: ReadonlySet<SetupGroup> = new Set(['failed', 'noyes', 'unclear', 'restart', 'flawed']);

/** What is not here after a run, and nothing on the screen can bring. The person did not leave it out. */
const NOT_COME: ReadonlySet<SetupGroup> = new Set(['behind', 'unknown']);
/** The rows of a result, where an app that did not come has one name in every place that counts it. */
export const asResult = (rows: readonly SetupRow[]): SetupRow[] => rows.map((row) => (NOT_COME.has(row.group) ? { ...row, group: 'absent' as const, home: undefined } : row));

/** Every app of the setup, also the one that comes with another. Each has its own choice. */
export const withAlso = <T extends SetupRow>(rows: readonly T[]): T[] => rows.flatMap((row) => [row, ...(row.also ?? []) as T[]]);

/** Where the list shows the app. After a run every app stands where the run left it. */
export const placeOf = ({ home, group }: SetupRow): SetupGroup => home ?? group;

/**
 * The apps with a question, also after the person answered it. A licence is a question of its own, and
 * comes after the replacements.
 */
export function askingRows(rows: readonly SetupRow[], what?: 'replace' | 'licence'): SetupRow[] {
  const isLicence = (row: SetupRow) => row.choice!.options.every((option) => option.licence);
  // An app that a person can get from its maker asks nothing. Its card has the other options.
  const asking = withAlso(rows).filter((row) => row.choice && ['replace', 'licence'].includes(placeOf(row)));
  return [
    ...(what === 'licence' ? [] : asking.filter((row) => !isLicence(row)).sort(byName)),
    ...(what === 'replace' ? [] : asking.filter(isLicence).sort(byName)),
  ];
}
export const isOpen = ({ choice }: SetupRow): boolean => choice?.chosen === null;

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** What the box of an app stands for. No run installs what is here, or what the person gets themselves. */
export const tickLabel = (row: SetupRow, name = quotedName(row.name)): string => {
  if (row.looksFor) return `Look for ${name}`;
  return ['self', 'setup', 'here'].includes(placeOf(row)) ? `Keep ${name} in this setup` : `Install ${name}`;
};

/** An app with those that come with it, as a person hears them. */
export const spokenNames = ({ name, also }: { name: string; also?: ReadonlyArray<{ name: string }> }): string => [name, also?.length ? `with ${also.map((other) => quotedName(other.name)).join(', ')}` : ''].filter(Boolean).join(', ');

/** The name that the app has in the save. It keeps its place on the board when another app comes for it. */
export const seatOf = ({ replacement, name }: SetupRow): string => replacement?.original ?? name;

export function boardItem(row: SetupRow): BoardItem {
  const { one, look } = GROUPS[row.group];
  // The tile says what the person needs for it, and its card says how.
  const more = row.word ?? (row.checksAgain && row.group !== 'out' ? 'Needs the administrator password' : undefined);
  const replacement = replacementText(row);
  return {
    key: row.key, name: row.name, seat: seatOf(row), turn: row.choice?.chosen ?? undefined, icon: row.icon, look,
    note: more ?? one.charAt(0).toUpperCase() + one.slice(1),
    iconNote: !more && replacement ? replacement.charAt(0).toUpperCase() + replacement.slice(1) : undefined,
    spoken: [spokenNames(row), one, more && lowerFirst(more), replacement, row.less?.text].filter(Boolean).join(', '),
    tick: row.ticked === undefined ? undefined : { on: row.ticked, label: tickLabel(row) },
  };
}
