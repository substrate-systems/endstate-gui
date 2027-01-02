/** Each thing that is left for the person, before a setup and after it. */
import type { ReactNode } from 'react';
import { Puzzle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AdditionRow } from '@/types';
import { nameOrCount, type AdditionGroup } from '@/lib/additions';
import { quotedName } from '@/lib/setup-text';
import { iconOf } from '@/lib/known-apps';
import { LeftForYou as Rows, LeftRows, MoreForYou, type LeftThing } from '../board/left-for-you';
import { WorkingButton } from '../board/parts';
import { Picture } from '../board/picture';
import { useRoom } from '../board/room';
import { CommandToCopy } from './command-to-copy';
import type { LookFirst } from './look-first';
import { boardItem, OPEN_ENDS, trayOrder, type SetupGroup, type SetupRow } from './rows';
import type { SettingsRowLeft } from './settings-left';
import { AdditionNames } from './setup-additions';
import { SeeThem } from './setup-part';
import { WithCommands } from './with-commands';

/** What the second try is about. */
export interface TryAgain { apps?: readonly SetupRow[]; modules?: readonly string[] }

/** The second try that is on, and what the last one of a row found. By the key of the row, as `leftRows` makes it. */
export interface TryState {
  /** The rows that Endstate works on now, and what happens to each. */
  working: ReadonlyMap<string, string>;
  /** Why the last try of a row changed nothing. */
  said: ReadonlyMap<string, string>;
  /** The work of these rows is done, and they go in a moment. */
  isDone?: boolean;
}
export const NOTHING_TRIED: TryState = { working: new Map(), said: new Map() };

/** The words that start the same again for an app. Endstate looks at the computer first. */
const AGAIN: Partial<Record<SetupGroup, string>> = { failed: 'Try again', noyes: 'Ask again' };

export interface LeftRow {
  key: string;
  name: string;
  row?: SetupRow;
  says: string;
  warns: boolean;
  /** The person must read it, so it is not in the quiet colour of a note. */
  mustRead?: boolean;
  command?: string;
  /** The person can do nothing about it here, so it has no button. */
  isFact?: boolean;
  press?: { label: string; what: TryAgain };
  /** The extensions and tools that it is about. */
  additions?: readonly AdditionRow[];
}

/** On the page of the result there is no room for the steps. The card of the app has them, and so has the whole list. */
const BY_HAND = 'You install it yourself. “Open” shows how';

export const appKey = (key: string): string => `app ${key}`;
export const settingsKey = (module: string): string => `settings ${module}`;

/** What a person can still do something about, one row each: apps first, then settings, then extensions and tools. */
export function leftRows(rows: readonly SetupRow[], settings: readonly SettingsRowLeft[], additions: readonly AdditionGroup[] = []): LeftRow[] {
  const apps = trayOrder([...rows]).filter((row) => OPEN_ENDS.has(row.group) || row.checksAgain);
  return [
    ...apps.map((row): LeftRow => ({
      key: appKey(row.key), name: row.name, row, says: (row.word ?? row.note ?? boardItem(row).note) ?? '', warns: OPEN_ENDS.has(row.group), command: row.command,
      press: AGAIN[row.group] ? { label: AGAIN[row.group]!, what: { apps: [row] } } : row.checksAgain ? { label: 'Check again', what: { apps: [row] } } : undefined,
    })),
    ...settings.map(({ module, name, app, says, warns, press, isFact }): LeftRow => ({
      key: settingsKey(module), name, row: app, says, warns, isFact, press: press ? { label: press, what: { modules: [module] } } : undefined,
    })),
    ...additions.map(({ key, rows: some, says, warns }): LeftRow => ({ key: `additions ${key}`, name: nameOrCount(some), says, warns: !!warns, additions: some })),
  ];
}

/** What to look at in an app before its settings are used. The app itself does it, so there is no button of Endstate for it. */
export const lookRows = (looks: readonly LookFirst[]): LeftRow[] => looks.map(({ key, name, app, says }) => ({ key, name, row: app, says, warns: false, mustRead: true }));

interface LeftForYouProps {
  title?: string;
  rows: readonly LeftRow[];
  tries?: TryState;
  blocked?: boolean;
  onTryAgain?: (what: TryAgain) => void;
  onOpen: (key: string) => void;
  /** All rows in a place of their own that scrolls. */
  whole?: boolean;
  /** A row of its own kind, before all others. */
  lead?: ReactNode;
}

/** The row of a thing, as each flow shows it. */
function thingOf(left: LeftRow, { tries, blocked, onTryAgain, onOpen, whole }: Pick<LeftForYouProps, 'blocked' | 'onTryAgain' | 'onOpen' | 'whole'> & { tries: TryState }): LeftThing {
  const { key, name, row, press } = left;
  const busy = tries.working.get(key);
  const said = tries.said.get(key);
  const isBrief = !whole && !!left.command && !!row;
  const says = busy ?? said ?? (isBrief ? `${/^You chose “[^”]+”\. /.exec(left.says)?.[0] ?? ''}${BY_HAND}` : left.says);
  return {
    key, name, says: <WithCommands text={says} />, warns: left.warns, mustRead: left.mustRead, isWorking: busy !== undefined, isNews: !!said,
    picture: <Picture item={{ ...(row ? boardItem(row) : left.additions ? { name, glyph: Puzzle } : { name, icon: iconOf({ name }) }), look: busy === undefined || tries.isDone ? 'plain' : 'busy' }} size={36} />,
    below: left.command && !isBrief && <CommandToCopy command={left.command} />,
    act: <>
      {left.additions && <SeeThem about={`${name}. ${left.says}`} title="Extensions and tools" isOne={left.additions.length === 1}><AdditionNames rows={left.additions} /></SeeThem>}
      {row && !left.isFact && (isBrief || !press || !onTryAgain) && <Button variant="ghost" size="sm" className="shrink-0 rounded-full text-foreground/75" aria-haspopup="dialog" aria-label={`Open ${quotedName(name)}`} data-left={row.key} onClick={() => onOpen(row.key)}>Open</Button>}
      {press && onTryAgain && <WorkingButton working={busy !== undefined} done={tries.isDone} disabled={blocked} aria-label={`${press.label}: ${name}`} onClick={() => onTryAgain(press.what)}>{press.label}</WorkingButton>}
    </>,
  };
}

/** The rows without room on the page, behind one button. */
export function MoreLeft({ rows, tries = NOTHING_TRIED, blocked, onTryAgain, onOpen }: Pick<LeftForYouProps, 'rows' | 'tries' | 'blocked' | 'onTryAgain' | 'onOpen'>) {
  return <MoreForYou tone="tone-setup" things={rows.map((left) => thingOf(left, { tries, blocked, onTryAgain, onOpen, whole: true }))} />;
}

/** Each thing that is left, with its button beside it. */
export function LeftForYou({ title = 'Left for you', rows, tries = NOTHING_TRIED, blocked, onTryAgain, onOpen, whole, lead }: LeftForYouProps) {
  const { height } = useRoom();
  const things = rows.map((left) => thingOf(left, { tries, blocked, onTryAgain, onOpen, whole }));
  if (!whole) return <Rows title={title} things={things} lead={lead} />;
  return <section aria-label={title}><LeftRows things={things} className="overflow-y-auto rounded-[20px] border-2 border-tone/30 bg-tone/[0.045] px-3 py-1.5 lg:rounded-[26px] lg:px-[18px] lg:py-2 [&>li:last-child]:border-b-0" style={{ maxHeight: height }} /></section>;
}
