/** "History": the saves that the engine keeps, what each one changed, and the ways back. */

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Copy, LoaderCircle, TriangleAlert } from 'lucide-react';
import type { AppSettings } from '@/settings';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FilterChip } from '@/components/ui/filter-chip';
import { copyText } from '@/lib/clipboard';
import { useComputerState } from '@/lib/computer-state';
import { installerLine } from '@/lib/manage-model';
import type { AppRow } from '@/lib/manage-known';
import { problemText } from '@/lib/ask-engine';
import { changeNote, entryNote, entryTitle, goingBack, notReadLines, onlyHereLine, stepProblem, when, workingTitle } from '@/lib/save-words';
import type { SaveChange, SaveEntry } from '@/lib/saves-answer';
import { useSavesList, useSaveSteps } from '@/lib/use-saves';
import { cn } from '@/lib/utils';
import { StepButtons, StepHeading } from '../board/parts';
import { AppIcon } from './app-icon';
import { OnlyHere } from './only-here';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** An update that is undone in the save stays on the computer. */
const onlyTheSave = (what: 'Undo' | 'Going back') => `${what} changes only your save. The apps on this computer stay as they are.`;

/** This screen belongs to no flow, so its one button is white. */
const MAIN = 'rounded-full bg-foreground font-semibold text-background hover:bg-foreground/90';

interface HistoryScreenProps {
  settings: AppSettings;
  /** The row of an app from the last look, which has its icon. */
  rowOf: (key: string) => AppRow | undefined;
  onSave: () => void;
  onBack: () => void;
}

export function HistoryScreen({ settings, rowOf, onSave, onBack }: HistoryScreenProps) {
  const { step, undo, askToGoBack, clear } = useSaveSteps(settings);
  const shown = useSavesList(settings, true, step);
  const { underWay } = useComputerState();
  const [chosen, setChosen] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const now = new Date();

  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const history = shown.phase === 'read' ? shown.list.history : [];
  const entry = history.find((save) => save.id === chosen) ?? history[0];
  const newest = history.find((save) => save.current);
  const onlyHere = shown.phase === 'read' ? onlyHereLine(shown.list, now) : null;
  const working = step?.phase === 'working' ? step.what : null;
  const problem = stepProblem(step, now);
  // Another command changes the computer or the save now, for example an update.
  const waits = underWay > 0 && !working && !!(entry?.canUndo || entry?.canGoBack);

  // The button that a person pressed cannot have the focus while its work goes on, and is gone when it is done, so the
  // focus goes to the title.
  const done = step?.phase === 'undone' ? step : null;
  const undoing = working === 'undo';
  useEffect(() => {
    if (undoing || done) title.current?.focus({ preventScroll: true });
  }, [undoing, done]);
  const stepNow = useRef(step);
  stepNow.current = step;

  const onKeyDown = (event: KeyboardEvent) => {
    // An Escape in the dialog comes here too, although the dialog is not inside.
    if (event.key !== 'Escape' || !root.current?.contains(event.target as Node)) return;
    onBack();
  };

  const goBackButton = useCallback(() => root.current?.querySelector<HTMLElement>('[data-go-back]') ?? null, []);

  // The title has the focus on this page too.
  const isEmpty = shown.phase === 'read' && history.length === 0;
  useEffect(() => { if (isEmpty) root.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }); }, [isEmpty]);

  const columns = !!entry || shown.phase === 'reading';
  const head = shown.phase === 'failed' ? 'The history could not be read' : 'What changed';

  if (isEmpty) {
    return (
      <div ref={root} onKeyDown={onKeyDown} data-testid="history-screen" className="flex min-h-[calc(100vh-7rem)] flex-col justify-center px-6 pb-10">
        <StepHeading step="history-empty" sub="Every change to your save is kept here, and you can undo it">Nothing has changed yet</StepHeading>
        <StepButtons><Button className={cn('h-12 px-7 text-base', MAIN)} onClick={onSave}>Save this computer</Button></StepButtons>
      </div>
    );
  }

  return (
    <div ref={root} onKeyDown={onKeyDown} data-testid="history-screen" className="flex min-h-full">
      <nav aria-label="Saves" className={cn('px-3 py-5 lg:py-6', columns ? 'sticky top-0 max-h-[calc(100vh-64px)] w-[248px] shrink-0 self-start overflow-y-auto lg:w-[316px]' : 'mx-auto w-full max-w-[720px] text-center')}>
        <h1 ref={title} tabIndex={-1} className="mb-3 break-words px-3 text-[22px] font-semibold leading-tight tracking-tight outline-none lg:text-[26px]">{head}</h1>
        {shown.phase === 'reading' && <LoaderCircle aria-label="Reading the history" className="mx-3 h-4 w-4 animate-spin text-manage motion-reduce:animate-none" />}
        {shown.phase === 'failed' && (
          <p className="px-3 text-sm text-muted-foreground">{shown.problem.installer ? installerLine(shown.problem.installer, now) : problemText(shown.problem)}</p>
        )}
        {history.length > 0 && (
          <ul>
            {history.map((save) => (
              <li key={save.id}>
                <FilterChip
                  pressed={save === entry}
                  onClick={() => { setChosen(save.id); clear(); }}
                  className={cn('flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left', save === entry ? 'bg-foreground/[0.12]' : 'hover:bg-foreground/[0.06]', FOCUS)}
                >
                  <span aria-hidden="true" className={cn('mt-1 h-3 w-3 shrink-0 rounded-[4px]', save.undoneAt ? 'border-2 border-muted-foreground' : save.kind === 'update' ? 'bg-manage-solid' : 'bg-blue-500')} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block break-words text-sm font-semibold leading-snug lg:text-[15px]', save.undoneAt && 'text-muted-foreground')}>{entryTitle(save)}</span>
                    <span className="block break-words text-[12.5px] font-normal leading-snug text-muted-foreground lg:text-[13px]">{entryNote(save, now)}</span>
                  </span>
                </FilterChip>
              </li>
            ))}
          </ul>
        )}
        {entry && (onlyHere
          ? <OnlyHere line={onlyHere} onSave={onSave} className="mt-3 px-3 text-[13px] text-muted-foreground" />
          : <p className="mt-3 px-3 text-[13px] text-muted-foreground">Kept on this computer</p>)}
      </nav>

      {entry && (
        <section aria-label={`${entryTitle(entry)}, ${entryNote(entry, now)}`} className="min-w-0 flex-1 border-l border-border px-5 py-5 lg:px-8 lg:py-6">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <h2 className="break-words text-[22px] font-semibold leading-tight tracking-tight lg:text-[26px]">{entryTitle(entry)}</h2>
              <p className="mt-1 text-sm text-muted-foreground lg:text-[15px]">{entryNote(entry, now)}</p>
            </div>
            <div className="flex items-center gap-3">
              {working && <LoaderCircle className="h-4 w-4 animate-spin text-manage motion-reduce:animate-none" aria-hidden="true" />}
              {entry.current && <span className="text-sm text-muted-foreground">Your save now</span>}
              {entry.canUndo && <Button className={cn('px-6', MAIN)} disabled={waits || !!working} onClick={() => void undo(entry)}>Undo</Button>}
              {entry.canGoBack && newest && (
                <Button data-go-back className={cn('px-5', MAIN)} disabled={waits || !!working} onClick={() => void askToGoBack(newest.id, entry)}>
                  Go back to this save
                </Button>
              )}
            </div>
          </div>

          {waits ? <p className="mt-1 text-[13px] text-muted-foreground">You can change your save when Endstate is done with your apps</p>
            : entry.canUndo && <p className="mt-1 text-[13px] text-muted-foreground">{onlyTheSave('Undo')}</p>}

          <div aria-live="polite">
            {working && working !== 'look' && <p className="sr-only">{workingTitle(working)}</p>}
            {/* The list and the button say the same to the eye when a person went back to a save. */}
            {done && <p className={done.to ? 'sr-only' : 'mt-3 text-sm'}>{done.to ? 'This is your save now' : 'Undone. Your save is as it was before.'}</p>}
            {problem && (
              <p className="mt-3 flex items-start gap-2 text-sm">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <span className="min-w-0 break-words">{problem}</span>
              </p>
            )}
          </div>

          <EntryApps key={entry.id} save={entry} rowOf={rowOf} />
        </section>
      )}

      <Dialog open={step?.phase === 'asks'} onOpenChange={(open) => { if (!open) clear(); }}>
        <DialogContent
          className="flex max-h-[calc(100vh-32px)] max-w-[520px] flex-col"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // Only "Cancel" leaves no step. After any other end of the dialog the button works no more or goes away.
            ((!stepNow.current && goBackButton()) || title.current)?.focus({ preventScroll: true });
          }}
        >
          {step?.phase === 'asks' && (
            <>
              <DialogHeader>
                <DialogTitle className="break-words leading-snug">Go back to your save of {inSentence(when(step.to.madeAt, now))}?</DialogTitle>
                <DialogDescription>{onlyTheSave('Going back')}</DialogDescription>
              </DialogHeader>
              <div role="region" aria-label="What changes in your save" tabIndex={0} className={cn('min-h-0 space-y-4 overflow-y-auto rounded-lg py-1 text-sm', FOCUS)}>
                {goingBack(step.answer).map((group) => (
                  <section key={group.title}>
                    <h3 className="mb-1 font-semibold tabular-nums">{group.title}, {group.items.length}</h3>
                    <ul className="space-y-0.5">
                      {group.items.map((item) => (
                        <li key={item.key} className="flex justify-between gap-4">
                          <span className="min-w-0 break-words">{item.name}</span>
                          {item.note && <span className="shrink-0 text-muted-foreground">{item.note}</span>}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
                {goingBack(step.answer).length === 0 && <p>The apps and the settings in your save stay the same</p>}
              </div>
              <DialogFooter>
                <Button variant="secondary" onClick={clear}>Cancel</Button>
                <Button className="bg-manage-solid text-white hover:bg-manage-solid/90" onClick={() => void undo({ id: step.newest, kind: '' }, step.to)}>Go back to this save</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** "Today, 18:03" inside a sentence. */
const inSentence = (text: string) => text.replace(/^(Today|Yesterday|Time)/, (word) => word.toLowerCase());

/** The apps that a save changed, or what a save by hand could not read. */
function EntryApps({ save, rowOf }: { save: SaveEntry; rowOf: HistoryScreenProps['rowOf'] }) {
  const changed = new Set(save.changes.map((change) => change.key));
  const rows: Array<{ change: SaveChange; note: string }> = [
    ...save.changes.map((change) => ({ change, note: changeNote(change) })),
    ...save.answers.filter((change) => !changed.has(change.key)).map((change) => ({ change, note: changeNote(change, true) })),
  ];
  const lines = save.notRead ? notReadLines(save.notRead) : [];
  const row = (change: SaveChange): AppRow => rowOf(change.key) ?? { key: change.key, source: '', ref: '', name: change.name, manual: false, update: { kind: 'none' } };
  const [copied, setCopied] = useState(false);
  const copy = () => copyText([entryTitle(save), ...rows.map(({ change, note }) => `${change.name}: ${note}`)].join('\n')).then(() => setCopied(true), () => {});
  return (
    <>
      {lines.map((line) => (
        <p key={line} className="mt-4 flex items-start gap-2 text-sm">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span className="min-w-0 break-words">{line}</span>
        </p>
      ))}
      {rows.length > 0 && (
        <>
          {/* The names stand in the list below. */}
          <div aria-hidden="true" data-testid="history-apps" className="mt-5 flex flex-wrap justify-center gap-2.5 rounded-[18px] border-2 border-foreground/30 px-5 py-5">
            {rows.map(({ change }) => <AppIcon key={change.key} row={row(change)} size={rows.length > 60 ? 24 : 32} marks={false} />)}
          </div>
          <div className="mt-6 flex items-baseline justify-between gap-4 border-b border-border pb-2">
            <h3 className="text-[15px] font-semibold">Every change</h3>
            <Button variant="link" size="inline" className="gap-1.5 text-sm font-normal text-foreground" onClick={() => void copy()}>
              {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
              <span aria-live="polite">{copied ? 'Copied' : 'Copy all'}</span>
            </Button>
          </div>
          <ul>
            {rows.map(({ change, note }) => (
              <li key={change.key} className="flex items-baseline gap-4 border-b border-border py-[7px] text-sm">
                <span className="w-[38%] min-w-0 shrink-0 break-words font-medium">{change.name}</span>
                <span className="min-w-0 flex-1 break-words text-muted-foreground">{note}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
