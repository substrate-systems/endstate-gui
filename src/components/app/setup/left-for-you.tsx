/** Each thing that is left for the person, before a setup and after it. */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { quotedName } from '@/lib/setup-text';
import { iconOf } from '@/lib/known-apps';
import { cn } from '@/lib/utils';
import { WorkingButton } from '../board/parts';
import { Picture } from '../board/picture';
import { useRoom } from '../board/room';
import { CommandToCopy } from './command-to-copy';
import type { LookFirst } from './look-first';
import { boardItem, OPEN_ENDS, trayOrder, type SetupGroup, type SetupRow } from './rows';
import type { SettingsRowLeft } from './settings-left';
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

/** These wait for the person, and nothing went wrong with them. */
// nosemgrep: ep-word-set-hint-js -- groups of this screen, not free text
const WAITS: ReadonlySet<SetupGroup> = new Set(['noyes', 'restart']);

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
  press?: { label: string; what: TryAgain };
}

/** On the page of the result there is no room for the steps. The card of the app has them, and so has the whole list. */
const BY_HAND = 'You install it yourself. “Open” shows how';

export const appKey = (key: string): string => `app ${key}`;
export const settingsKey = (module: string): string => `settings ${module}`;

/** What a person can still do something about, one row each: apps first, then settings. */
export function leftRows(rows: readonly SetupRow[], settings: readonly SettingsRowLeft[]): LeftRow[] {
  const apps = trayOrder([...rows]).filter((row) => OPEN_ENDS.has(row.group) || row.checksAgain);
  return [
    ...apps.map((row): LeftRow => ({
      key: appKey(row.key), name: row.name, row, says: (row.word ?? row.note ?? boardItem(row).note) ?? '', warns: OPEN_ENDS.has(row.group) && !WAITS.has(row.group), command: row.command,
      press: AGAIN[row.group] ? { label: AGAIN[row.group]!, what: { apps: [row] } } : row.checksAgain ? { label: 'Check again', what: { apps: [row] } } : undefined,
    })),
    ...settings.map(({ module, name, app, says, warns, press }): LeftRow => ({
      key: settingsKey(module), name, row: app, says, warns, press: press ? { label: press, what: { modules: [module] } } : undefined,
    })),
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

/** Each thing that is left, with its button beside it. The row stays while Endstate works on it, and goes when nothing is left. */
export function LeftForYou({ title = 'Left for you', rows, tries = NOTHING_TRIED, blocked, onTryAgain, onOpen, whole, lead }: LeftForYouProps) {
  const { small, height } = useRoom();
  const list = useRef<HTMLUListElement>(null);
  // The row of the button that the person pressed goes when its work is done. The focus goes on to the one in its place.
  const pressed = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (pressed.current === null || tries.working.size > 0 || document.activeElement !== document.body) return;
    const buttons = Array.from(list.current?.querySelectorAll<HTMLElement>(':scope > li button') ?? []);
    (buttons[Math.min(pressed.current, buttons.length - 1)] ?? document.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
    pressed.current = null;
  }, [rows, tries]);
  return (
    <section aria-label={title} className={whole ? undefined : 'mx-auto mt-2 max-w-[640px] lg:mt-3'}>
      {!whole && !small && <h2 className="mb-1 px-1 text-[14px] font-semibold">{title}</h2>}
      {lead && <div className={cn('px-1 py-1.5', rows.length > 0 && 'border-b border-border')}>{lead}</div>}
      {rows.length > 0 && <ul ref={list} className={cn(whole && 'overflow-y-auto rounded-[20px] border-2 border-tone/30 bg-tone/[0.045] px-3 py-1.5 lg:rounded-[26px] lg:px-[18px] lg:py-2')} style={whole ? { maxHeight: height } : undefined}>
        {rows.map((left, at) => {
          const { key, name, row, press } = left;
          const busy = tries.working.get(key);
          const said = tries.said.get(key);
          const isBrief = !whole && !!left.command && !!row;
          const says = busy ?? said ?? (isBrief ? `${/^You chose “[^”]+”\. /.exec(left.says)?.[0] ?? ''}${BY_HAND}` : left.says);
          return (
            <li key={key} data-row={key} aria-busy={busy !== undefined || undefined} className="flex min-h-[52px] items-center gap-3 border-t border-border px-1 py-1.5 first:border-t-0">
              <Picture item={{ ...(row ? boardItem(row) : { name, icon: iconOf({ name }) }), look: busy === undefined || tries.isDone ? 'plain' : 'busy' }} size={34} />
              <span className="min-w-0 flex-1 break-words text-[14.5px] font-semibold leading-snug">
                {name}
                <span role={busy !== undefined || said ? 'status' : undefined} className={cn('block text-[13px] font-normal', busy !== undefined ? 'text-muted-foreground' : left.warns ? 'text-status-warning' : left.mustRead ? 'text-foreground/85' : 'text-muted-foreground')}><WithCommands text={says} /></span>
                {left.command && !isBrief && <CommandToCopy command={left.command} />}
              </span>
              {row && (isBrief || !press || !onTryAgain) && <Button variant="ghost" size="sm" className="shrink-0 rounded-full text-foreground/75" aria-haspopup="dialog" aria-label={`Open ${quotedName(name)}`} data-left={row.key} onClick={() => onOpen(row.key)}>Open</Button>}
              {press && onTryAgain && <WorkingButton working={busy !== undefined} done={tries.isDone} disabled={blocked} aria-label={`${press.label}: ${name}`} onClick={() => { pressed.current = at; onTryAgain(press.what); }}>{press.label}</WorkingButton>}
            </li>
          );
        })}
      </ul>}
    </section>
  );
}
