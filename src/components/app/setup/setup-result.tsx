import { asLine, quotedName } from '@/lib/setup-text';
import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { GoButton, SideButton, StepButtons } from '../board/parts';
import { Picture } from '../board/picture';
import { Column, useRoom } from '../board/room';
import { CommandToCopy } from './command-to-copy';
import { appCount, askingRows, boardItem, asResult, isOpen, LEFT, OPEN_ENDS, openEndsOf, resultHeadingOf, trayOrder, type SetupGroup, type SetupRow } from './rows';
import { AppsHeading, SetupApps, useAppsView } from './setup-apps';
import type { WayBack } from './way-back';
import { WithCommands } from './with-commands';

interface LeftProps {
  rows: SetupRow[];
  blocked?: boolean;
  onRetry?: () => void;
  /** What the setup would do now, for an app that the person installed since. */
  onCheckAgain?: () => void;
  onOpen: (key: string) => void;
}

/** The words that start the same run once more. Endstate looks at the computer first. */
const AGAIN: Partial<Record<SetupGroup, (count: number) => string>> = {
  failed: (count) => (count === 1 ? 'Try again' : `Try ${count} again`),
  noyes: (count) => (count === 1 ? 'Ask again' : `Ask ${count} again`),
};

/** What is left for the person, and behind it what did not come at all, each with its reason. */
function LeftForYou({ rows, blocked, onRetry, onCheckAgain, onOpen }: LeftProps) {
  const { small } = useRoom();
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 1);
  const absent = rows.filter(({ group }) => group === 'absent').length;
  const title = absent === 0 ? 'Left for you' : absent === rows.length ? 'Did not come' : 'Left for you, and did not come';
  const more = rows.length > 1 && (
    <Button variant="ghost" size="sm" className="h-7 shrink-0 text-muted-foreground" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show less' : `Show ${rows.length - 1} more`}</Button>
  );
  return (
    <section className="mx-auto mt-1.5 max-w-[760px] lg:mt-3 lg:max-w-[640px]">
      {/* A small window has no room for a line with the heading alone. */}
      <div className={small ? 'sr-only' : 'mb-1 flex min-h-7 items-center justify-between'}>
        <h2 id="left-for-you" className="text-[14px] font-semibold">{title}</h2>
        {!small && more}
      </div>
      <ul aria-labelledby="left-for-you" className="rounded-2xl border border-border">
        {shown.map((row) => {
          const item = boardItem(row);
          const like = rows.filter(({ group }) => group === row.group);
          const says = row.word ?? row.note;
          const again = AGAIN[row.group]?.(like.length);
          return (
            <li key={row.key} className="flex items-center gap-3 border-t border-border px-3.5 py-1.5 first:border-t-0 lg:py-2">
              <Picture item={{ ...item, look: 'plain' }} size={32} />
              <span className="min-w-0 flex-1 break-words text-[14px] font-medium leading-snug">
                {row.name}
                <span className={OPEN_ENDS.has(row.group) ? 'block text-[13px] font-normal text-status-warning' : 'block text-[13px] font-normal text-muted-foreground'}><WithCommands text={(row.group === 'absent' ? asLine(['Did not come', says].filter(Boolean).join('. ')) : says ?? item.note) ?? ''} /></span>
                {row.command && <CommandToCopy command={row.command} />}
              </span>
              {row.checksAgain && onCheckAgain && row === rows.find(({ checksAgain }) => checksAgain) && <Button variant="secondary" size="sm" className="shrink-0 rounded-full" disabled={blocked} onClick={onCheckAgain}>Check again</Button>}
              {again
                ? onRetry && row === like[0] && <Button variant="secondary" size="sm" className="shrink-0 rounded-full" disabled={blocked} onClick={onRetry}>{again}</Button>
                : <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground" aria-haspopup="dialog" aria-label={`Open ${quotedName(row.name)}`} data-left={row.key} onClick={() => onOpen(row.key)}>Open</Button>}
              {small && row === shown[0] && more}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface SetupResultProps {
  rows: SetupRow[];
  /** The name of the system here. */
  system: string;
  /** Instead of the count of apps, when that would not say how the run ended. */
  heading?: string;
  /** What did not go as asked, besides the apps. Empty when the heading says it. */
  trouble?: string;
  /** What happened with the settings and the files of the setup itself, and what was left as it is. */
  children?: ReactNode;
  /** The same run again, for the apps that failed. */
  onRetry?: () => void;
  /** Another look, for the apps that the person installs themselves. */
  onCheckAgain?: () => void;
  /** To the choices that are left. */
  onChooseMore?: () => void;
  /** Absent when there is nothing to undo here. */
  onUndo?: () => void;
  /** What the undo is called, and what it leaves or where another way back is. */
  wayBack?: WayBack;
  onOpenLink?: (link: string) => void;
  onDone: () => void;
  /** Endstate works on something else, so nothing new can start. */
  blocked?: boolean;
  /** Another button beside "Done". */
  extra?: ReactNode;
  /** What is left before all of it can come, right above the buttons. */
  above?: ReactNode;
  /** What is good to know after all of it. It scrolls with the page, so that it lies over no app. */
  reminder?: ReactNode;
  /** `above` takes so much room that a small window has none left for the settings. */
  crowded?: boolean;
}

/** One state for each app after a run, what is left for the person, and the undo of the whole setup. */
export function SetupResult({ rows: before, system, heading, trouble, children, onRetry, onCheckAgain, onChooseMore, onUndo, wayBack = {}, onOpenLink, onDone, blocked, extra, above, reminder, crowded }: SetupResultProps) {
  const rows = useMemo(() => asResult(before), [before]);
  const apps = useAppsView(rows);
  const left = trayOrder(rows).filter((row) => LEFT.has(row.group));
  const absent = trayOrder(rows).filter(({ group }) => group === 'absent');
  const open = askingRows(rows).filter(isOpen).length;
  const ends = openEndsOf(rows, trouble);
  const main = ends.length > 0 ? ends.join('. ')
    : left.length === 0 ? undefined
    // Nothing waits for an answer about an app that the person gets themselves, or that needs the one-time setup.
    : left.some(({ group }) => group === 'self' || group === 'setup') ? `${left.length === 1 ? '1 other is' : `${left.length} others are`} left for you`
    : `${left.length === 1 ? '1 other waits' : `${left.length} others wait`} here until you choose`;
  const lack = absent.length > 0 && `${appCount(absent.length)} did not come`;
  // An empty `trouble` means that the heading says it.
  const sub = trouble === '' && ends.length === 0 ? '' : asLine([main, lack].filter(Boolean).join('. ')) || 'The setup did all that you asked';

  return (
    <Column tight onKeyDown={apps.onKeyDown} data-testid="setup-result">
      <AppsHeading apps={apps} rows={rows} sub={sub} system={system} step="result" crowded={crowded}>{heading ?? resultHeadingOf(rows)}</AppsHeading>
      <SetupApps rows={rows} apps={apps} label="The result" onOpenLink={onOpenLink} />
      {children}
      {left.length + absent.length > 0 && <LeftForYou rows={[...left, ...absent]} blocked={blocked} onRetry={onRetry} onCheckAgain={onCheckAgain} onOpen={(key) => apps.set({ open: { key, at: 'left' } })} />}
      {reminder}
      <StepButtons above={<>{above}{wayBack.text && <p data-testid="way-back" className="mx-auto max-w-[680px] break-words text-center text-[13px] text-muted-foreground">{wayBack.text}</p>}</>}>
        {onChooseMore && open > 0
          ? <><GoButton onClick={onChooseMore} disabled={blocked}>{open === 1 ? 'Go through 1 choice' : `Go through ${open} choices`}</GoButton><SideButton onClick={onDone}>Done</SideButton></>
          : <GoButton onClick={onDone}>Done</GoButton>}
        {extra}
        {onUndo && <Button variant="ghost" className="rounded-full text-muted-foreground" onClick={onUndo} disabled={blocked}>{wayBack.button ?? 'Undo this setup'}</Button>}
      </StepButtons>
    </Column>
  );
}
