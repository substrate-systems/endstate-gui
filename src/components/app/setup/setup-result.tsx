import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { asLine, quotedName } from '@/lib/setup-text';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { GoButton, LowButton, SideButton, StepButtons, WorkingButton } from '../board/parts';
import { Picture } from '../board/picture';
import { Column, useRoom } from '../board/room';
import { CommandToCopy } from './command-to-copy';
import { appCount, askingRows, asResult, boardItem, countRows, isOpen, LEFT, OPEN_ENDS, resultHeadingOf, trayOrder, type SetupGroup, type SetupRow } from './rows';
import { AppsHeading, SetupApps, useAppsView } from './setup-apps';
import { choicesLeft } from './setup-board';
import { SetupTopic } from './setup-topic';
import type { SettingsRowLeft } from './settings-left';
import type { WayBack } from './way-back';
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
const NOTHING_TRIED: TryState = { working: new Map(), said: new Map() };

/** The words that start the same again for an app. Endstate looks at the computer first. */
const AGAIN: Partial<Record<SetupGroup, string>> = { failed: 'Try again', noyes: 'Ask again' };

interface LeftRow {
  key: string;
  name: string;
  row?: SetupRow;
  says: string;
  warns: boolean;
  command?: string;
  press?: { label: string; what: TryAgain };
}

export const appKey = (key: string): string => `app ${key}`;
export const settingsKey = (module: string): string => `settings ${module}`;

/** What a person can still do something about, one row each: apps first, then settings. */
function leftRows(rows: readonly SetupRow[], settings: readonly SettingsRowLeft[]): LeftRow[] {
  const apps = trayOrder([...rows]).filter((row) => OPEN_ENDS.has(row.group) || row.checksAgain);
  return [
    ...apps.map((row): LeftRow => ({
      key: appKey(row.key), name: row.name, row, says: (row.word ?? row.note ?? boardItem(row).note) ?? '', warns: OPEN_ENDS.has(row.group), command: row.command,
      press: AGAIN[row.group] ? { label: AGAIN[row.group]!, what: { apps: [row] } } : row.checksAgain ? { label: 'Check again', what: { apps: [row] } } : undefined,
    })),
    ...settings.map(({ module, name, app, says, warns, press }): LeftRow => ({
      key: settingsKey(module), name, row: app, says, warns, press: press ? { label: press, what: { modules: [module] } } : undefined,
    })),
  ];
}

interface LeftForYouProps {
  rows: readonly LeftRow[];
  tries: TryState;
  blocked?: boolean;
  onTryAgain?: (what: TryAgain) => void;
  onOpen: (key: string) => void;
  /** All rows in a place of their own that scrolls. */
  whole?: boolean;
}

/** Each thing that is left, with its button beside it. The row stays while Endstate works on it, and goes when nothing is left. */
function LeftForYou({ rows, tries, blocked, onTryAgain, onOpen, whole }: LeftForYouProps) {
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
    <section aria-label="Left for you" className={whole ? undefined : 'mx-auto mt-2 max-w-[640px] lg:mt-3'}>
      {!whole && !small && <h2 className="mb-1 px-1 text-[14px] font-semibold">Left for you</h2>}
      <ul ref={list} className={cn(whole && 'overflow-y-auto rounded-[20px] border-2 border-tone/30 bg-tone/[0.045] px-3 py-1.5 lg:rounded-[26px] lg:px-[18px] lg:py-2')} style={whole ? { maxHeight: height } : undefined}>
        {rows.map((left, at) => {
          const { key, name, row, press } = left;
          const busy = tries.working.get(key);
          const said = tries.said.get(key);
          const says = busy ?? said ?? left.says;
          return (
            <li key={key} data-row={key} aria-busy={busy !== undefined || undefined} className="flex min-h-[52px] items-center gap-3 border-t border-border px-1 py-1.5 first:border-t-0">
              <Picture item={{ ...(row ? boardItem(row) : { name, icon: undefined }), look: busy === undefined || tries.isDone ? 'plain' : 'busy' }} size={34} />
              <span className="min-w-0 flex-1 break-words text-[14.5px] font-semibold leading-snug">
                {name}
                <span role={busy !== undefined || said ? 'status' : undefined} className={cn('block text-[13px] font-normal', busy === undefined && left.warns ? 'text-status-warning' : 'text-muted-foreground')}><WithCommands text={says} /></span>
                {left.command && <CommandToCopy command={left.command} />}
              </span>
              {press && onTryAgain
                ? <WorkingButton working={busy !== undefined} done={tries.isDone} disabled={blocked} aria-label={`${press.label}: ${name}`} onClick={() => { pressed.current = at; onTryAgain(press.what); }}>{press.label}</WorkingButton>
                : row && <Button variant="ghost" size="sm" className="shrink-0 rounded-full text-foreground/75" aria-haspopup="dialog" aria-label={`Open ${quotedName(name)}`} data-left={row.key} onClick={() => onOpen(row.key)}>Open</Button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface SetupResultProps {
  rows: SetupRow[];
  /** The settings that are not in, one row each. */
  settings?: readonly SettingsRowLeft[];
  /** The name of the system here. */
  system: string;
  /** Instead of the count of apps, when that would not say how the run ended. */
  heading?: string;
  /** What did not go as asked, besides the apps. Empty when the heading says it. */
  trouble?: string;
  /** What happened with the settings and the files of the setup itself, and what was left as it is. */
  children?: ReactNode;
  tries?: TryState;
  /** The same again, for one row that is left or for some. */
  onTryAgain?: (what: TryAgain) => void;
  /** To the choices that are left. */
  onChooseMore?: (what: 'replace' | 'licence' | 'list') => void;
  /** Absent when there is nothing to undo here. */
  onUndo?: () => void;
  /** What the undo is called, and what it leaves or where another way back is. */
  wayBack?: WayBack;
  onOpenLink?: (link: string) => void;
  onDone: () => void;
  /** How to leave the list of one count, for the button Back. */
  onTopic?: (leave: (() => void) | null) => void;
  /** Endstate works on something else, so nothing new can start. */
  blocked?: boolean;
  /** Another quiet button. */
  extra?: ReactNode;
  /** What is left before all of it can come, right above the buttons. */
  above?: ReactNode;
  /** What is good to know after all of it. It scrolls with the page, so that it lies over no app. */
  reminder?: ReactNode;
  /** `above` takes so much room that a small window has none left for the settings. */
  crowded?: boolean;
}

/** One state for each app after a run, what is left for the person, and the undo of the whole setup. */
export function SetupResult({ rows: before, settings = [], system, heading, trouble, children, tries = NOTHING_TRIED, onTryAgain, onChooseMore, onUndo, wayBack = {}, onOpenLink, onDone, onTopic, blocked, extra, above, reminder, crowded }: SetupResultProps) {
  const { small } = useRoom();
  const rows = useMemo(() => asResult(before), [before]);
  const apps = useAppsView(rows, onTopic);
  const left = leftRows(rows, settings);
  const { replace, licences, label } = choicesLeft(rows);
  const waiting = replace + licences;
  const atWork = useMemo(() => new Set(rows.filter(({ key }) => tries.working.has(appKey(key))).map(({ key }) => key)), [rows, tries]);
  const mustSee = left.filter(({ warns }) => warns).length;
  const asked = new Set([...askingRows(rows).filter(isOpen), ...left.flatMap(({ row }) => row ?? [])].map(({ key }) => key));
  const others = rows.filter(({ key, group }) => LEFT.has(group) && !asked.has(key)).length;
  const { absent } = countRows(rows);
  /** Said only when nothing is open. */
  const end = others > 0 ? `${others === 1 ? '1 other is' : `${others} others are`} left for you`
    : onUndo ? 'You can undo this at any time' : absent > 0 ? `${appCount(absent)} did not come` : 'The setup did all that you asked';
  const sub = trouble === '' && mustSee === 0 ? '' : asLine([
    trouble,
    waiting > 0 && `The other ${waiting === 1 ? 'one waits' : `${waiting} wait`} here until you choose`,
    waiting === 0 && !trouble && left.length > 0 && `${left.length === 1 ? '1 thing is' : `${left.length} things are`} left for you`,
    waiting === 0 && !trouble && left.length === 0 && end,
  ].filter(Boolean).join('. '));
  // A small window has room for one row beside the settings and the buttons.
  const shown = left.slice(0, small || crowded ? 1 : 2);
  const again = left.flatMap(({ press }) => (press?.label === 'Try again' ? [press.what] : []));
  const openCard = (key: string) => apps.set({ open: { key, at: 'left' } });
  const list = (whole: boolean) => <LeftForYou whole={whole} rows={whole ? left : shown} tries={tries} blocked={blocked} onTryAgain={onTryAgain} onOpen={openCard} />;

  if (apps.topic) {
    return (
      <SetupTopic
        apps={apps} topic={apps.topic} rows={rows} system={system} busy={blocked} onOpenLink={onOpenLink}
        onCheckAgain={onTryAgain && ((row) => onTryAgain({ apps: [row] }))}
        leftCount={left.length}
        left={left.length === 0 ? <p className="rounded-[20px] border-2 border-tone/30 px-5 py-8 text-center text-[14px] text-muted-foreground">Nothing is left for you</p> : list(true)}
        besides={apps.topic === 'left' && again.length > 1 && onTryAgain && (
          <WorkingButton big working={tries.working.size > 1} disabled={blocked} onClick={() => onTryAgain({ apps: again.flatMap((what) => what.apps ?? []), modules: again.flatMap((what) => what.modules ?? []) })}>Try all again</WorkingButton>
        )}
      />
    );
  }
  return (
    <Column tight onKeyDown={apps.onKeyDown} data-testid="setup-result">
      <AppsHeading apps={apps} rows={rows} sub={sub} system={system} step="result" crowded={crowded}>{heading ?? resultHeadingOf(rows)}</AppsHeading>
      <SetupApps rows={rows} apps={apps} atWork={atWork} label="The result" onOpenLink={onOpenLink} />
      {apps.view === 'icons' && left.length > 0 && list(false)}
      {apps.view === 'icons' && children}
      {apps.view === 'icons' && reminder}
      <StepButtons
        above={<>{above}{wayBack.text && <p data-testid="way-back" className="mx-auto max-w-[680px] break-words text-center text-[13px] text-muted-foreground">{wayBack.text}</p>}</>}
        low={<>
          {left.length > shown.length && <LowButton onClick={() => apps.set({ topic: 'left' })}>Show {left.length - shown.length} more for you</LowButton>}
          {extra}
          {onUndo && <LowButton onClick={onUndo} disabled={blocked}>{wayBack.button ?? 'Undo'}</LowButton>}
          {onChooseMore && waiting > 0 && <LowButton onClick={onDone} disabled={blocked}>Later</LowButton>}
        </>}
      >
        {onChooseMore && waiting > 0 ? (
          <>
            <GoButton onClick={() => onChooseMore(replace > 0 ? 'replace' : 'licence')} disabled={blocked}>{label}</GoButton>
            {replace > 1 && <SideButton onClick={() => onChooseMore('list')} disabled={blocked}>Let Endstate choose</SideButton>}
          </>
        ) : <GoButton onClick={onDone} disabled={blocked}>Done</GoButton>}
      </StepButtons>
    </Column>
  );
}
