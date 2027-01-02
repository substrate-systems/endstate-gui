/** "History": the saves that the engine keeps and the setups that this app ran, what each one changed, and the ways back. */

import { useCallback, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';
import type { AppSettings } from '@/settings';
import { Button } from '@/components/ui/button';
import { FilterChip } from '@/components/ui/filter-chip';
import { copyText } from '@/lib/clipboard';
import { useComputerState } from '@/lib/computer-state';
import { useHostOs } from '@/lib/host-os';
import { iconOf } from '@/lib/known-apps';
import { installerLine } from '@/lib/manage-model';
import type { AppRow } from '@/lib/manage-known';
import { appKey } from '@/lib/answer-shape';
import { problemText } from '@/lib/ask-engine';
import { changeNote, entryNote, entryTitle, goingBack, notReadLines, onlyHereLine, stepProblem, when, workingTitle } from '@/lib/save-words';
import type { SaveChange, SaveEntry } from '@/lib/saves-answer';
import { canOpenAgain, changedNothing, SetupHistoryContext, takesBack, undoneNote, useSetups, type SetupDone } from '@/lib/setups-done';
import { setupNote, setupStays, setupSteps, setupTitle } from '@/lib/setup-history-words';
import { useSavesList, useSaveSteps } from '@/lib/use-saves';
import { cn } from '@/lib/utils';
import { ARRIVES, SideButton, StepButtons, StepHeading, WorkingButton } from '../board/parts';
import { Question } from '../board/question';
import { UndoButton } from '../setup/setup-undo';
import { AppIcon } from './app-icon';
import { OnlyHere } from './only-here';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** An update that is undone in the save stays on the computer. */
const onlyTheSave = (what: 'Undo' | 'Going back') => `${what} changes only your save. The apps on this computer stay as they are.`;

interface HistoryScreenProps {
  settings: AppSettings;
  /** The row of an app from the last look, which has its icon. */
  rowOf: (key: string) => AppRow | undefined;
  onSave: () => void;
  onBack: () => void;
}

/** One line of the list: a save, or a setup. */
type Entry = { id: string; at: string | undefined; title: string; note: string; isUndone: boolean; tone: string } & ({ save: SaveEntry; setup?: undefined } | { setup: SetupDone; save?: undefined });

function entriesOf(saves: readonly SaveEntry[], setups: readonly SetupDone[], now: Date): Entry[] {
  const kept = saves.map((save): Entry => ({
    id: save.id, at: save.madeAt, title: entryTitle(save), note: entryNote(save, now), isUndone: !!save.undoneAt, tone: save.kind === 'update' ? 'tone-manage' : 'tone-save', save,
  }));
  const ran = setups.map((setup): Entry => ({
    id: `setup:${setup.id}`, at: setup.at, title: setupTitle(setup), note: setupNote(setup, now), isUndone: undoneNote(setup) === 'undone', tone: 'tone-setup', setup,
  }));
  // The engine has its saves in order, also one without a time. A setup goes before the first save that is older.
  const all: Entry[] = [];
  for (const save of kept) {
    while (ran.length > 0 && save.at && Date.parse(ran[0].at!) > Date.parse(save.at)) all.push(ran.shift()!);
    all.push(save);
  }
  return [...all, ...ran];
}

export function HistoryScreen({ settings, rowOf, onSave, onBack }: HistoryScreenProps) {
  const { step, undo, askToGoBack, clear } = useSaveSteps(settings);
  const [times, setTimes] = useState(0);
  const saved = useSavesList(settings, true, step, times);
  const { shown: ran, readAgain } = useSetups();
  const around = useContext(SetupHistoryContext);
  const { underWay } = useComputerState();
  const onWindows = useHostOs() === 'windows';
  const [chosen, setChosen] = useState<string | null>(null);
  const [isTrying, setIsTrying] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const now = new Date();

  const history = saved.phase === 'read' ? saved.list.history : [];
  const setups = ran.phase === 'read' ? ran.setups : [];
  const isReading = saved.phase === 'reading' || ran.phase === 'reading';
  const entries = isReading ? [] : entriesOf(history, setups, now);
  const from = entries.find(({ setup }) => setup?.runId && setup.runId === around?.runId);
  // Another try of a setup can change nothing. It stands in the list, and does not hide the one before it, which has the undo.
  const start = from ?? entries[0];
  const entry = entries.find(({ id }) => id === chosen) ?? entries.slice(entries.indexOf(start)).find(({ setup }) => !setup || !changedNothing(setup)) ?? start;
  const newest = history.find((save) => save.current);
  const onlyHere = saved.phase === 'read' ? onlyHereLine(saved.list, now) : null;
  const working = step?.phase === 'working' ? step.what : null;
  const problem = stepProblem(step, now);
  /** The engine takes setups back from the newest one. */
  const nextBack = setups.find((setup) => takesBack(setup, !!around?.canRemoveApps));
  const back = entry?.setup ? takesBack(entry.setup, !!around?.canRemoveApps) : null;
  const opens = around && entry?.setup && canOpenAgain(entry.setup) ? entry.setup : null;
  // A page has one filled button.
  const BackButton = opens ? SideButton : UndoButton;
  // Another command changes the computer or the save now, for example an update.
  const isBusy = underWay > 0 && !working;
  const waits = isBusy && !!(entry?.save?.canUndo || entry?.save?.canGoBack);
  /** A later setup can go back too. */
  const isBehind = !!back && entry?.setup !== nextBack;
  const setupWaits = !!back && (isBusy || !!around?.isBusy);

  const failed = saved.phase === 'failed' || ran.phase === 'failed';
  const page = isReading ? 'reading' : entries.length > 0 ? 'list' : failed ? 'not-read' : 'empty';
  // The title has the focus on every page of this screen.
  const heading = page === 'reading' || page === 'list' ? 'list' : page;
  useEffect(() => root.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }), [heading]);
  useEffect(() => setIsTrying(false), [saved, ran]);
  const tryAgain = () => {
    setIsTrying(true);
    setTimes((before) => before + 1);
    readAgain();
  };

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

  const why = saved.phase === 'failed' ? (saved.problem.installer ? installerLine(saved.problem.installer, now) : problemText(saved.problem)) : null;
  if (page === 'empty' || page === 'not-read') {
    return (
      <div ref={root} onKeyDown={onKeyDown} data-testid="history-screen" className="flex min-h-full flex-col justify-center px-6 py-10">
        {page === 'empty' ? (
          <>
            <StepHeading step="history-empty" sub="What Endstate saves and sets up shows here">Nothing has changed yet</StepHeading>
            <StepButtons className="mt-7 lg:mt-[30px]">
              {around && <UndoButton onClick={around.onSetUp}>Set up this computer</UndoButton>}
              <SideButton onClick={onSave}>Save this computer</SideButton>
            </StepButtons>
          </>
        ) : (
          <>
            <StepHeading
              step="history-not-read" sub="Your apps and your saves are as they were"
              afterSub={why && <p className="mx-auto mt-2 max-w-[640px] break-words text-[14px] text-muted-foreground">{why}</p>}
            >
              The history can’t be read
            </StepHeading>
            <StepButtons className="mt-7 lg:mt-[30px]">
              <WorkingButton big working={isTrying} onClick={tryAgain} className="h-11 border-transparent bg-foreground px-[26px] text-[16px] text-background hover:bg-foreground/85 hover:text-background lg:h-12">Try again</WorkingButton>
            </StepButtons>
          </>
        )}
      </div>
    );
  }

  return (
    <div ref={root} onKeyDown={onKeyDown} data-testid="history-screen" className="flex min-h-full">
      <nav aria-label="What changed" className="sticky top-0 max-h-[calc(100vh-56px)] w-[248px] shrink-0 self-start overflow-y-auto px-3 py-5 lg:w-[315px] lg:px-3.5 lg:py-[26px]">
        <h1 ref={title} tabIndex={-1} className="mb-2.5 break-words px-3.5 text-[22px] font-semibold leading-[1.15] tracking-[-0.025em] outline-none lg:text-[26px]">What changed</h1>
        {page === 'reading' && <LoaderCircle aria-label="Reading the history" className="mx-3.5 h-4 w-4 animate-spin text-muted-foreground motion-reduce:animate-none" />}
        <ul>
          {entries.map((one) => (
            <li key={one.id} className={ARRIVES}>
              <FilterChip
                pressed={one === entry}
                onClick={() => { setChosen(one.id); clear(); }}
                className={cn('flex w-full items-start gap-3 rounded-xl px-3.5 py-2.5 text-left', one === entry ? 'bg-foreground/[0.12]' : 'hover:bg-foreground/[0.06]', FOCUS)}
              >
                <span aria-hidden="true" className={cn('mt-1 h-[13px] w-[13px] shrink-0 rounded-[4px]', one.tone, 'bg-tone')} />
                <span className="min-w-0 flex-1">
                  <span className={cn('block break-words text-sm font-semibold leading-snug lg:text-[15px] lg:leading-tight', one.isUndone && 'text-muted-foreground line-through')}>{one.title}</span>
                  <span className="block break-words text-[12.5px] font-normal leading-snug text-muted-foreground lg:text-[13.5px] lg:leading-tight">{one.note}</span>
                </span>
              </FilterChip>
            </li>
          ))}
        </ul>
        {entry && (onlyHere
          ? <OnlyHere line={onlyHere} onSave={onSave} className="mt-4 px-3.5 text-[13px] text-muted-foreground" />
          : <p className="mt-4 px-3.5 text-[13px] text-muted-foreground">Kept on this computer</p>)}
        {entry && failed && (
          // One of the two lists is here, so the other one does not hide it.
          <div className="mt-4 px-3.5 text-[13px] text-muted-foreground">
            <p className="break-words">{saved.phase === 'failed' ? 'Your saves can’t be read' : 'The setups can’t be read'}</p>
            {why && <p className="mt-1 break-words">{why}</p>}
            <Button variant="link" size="inline" className="mt-1 font-medium text-foreground underline" disabled={isTrying} onClick={tryAgain}>Try again</Button>
          </div>
        )}
      </nav>

      {entry && (
        <section key={entry.id} aria-label={`${entry.title}, ${entry.note}`} className={cn('min-w-0 flex-1 border-l border-border px-5 py-5 lg:px-[30px] lg:py-[26px] lg:pr-11', ARRIVES)}>
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
            <div className="min-w-0">
              <h2 className="break-words text-[22px] font-semibold leading-[1.15] tracking-[-0.025em] lg:text-[26px]">{entry.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground lg:text-[15px]">{entry.note}</p>
            </div>
            <div className="flex items-center gap-3">
              {working && <LoaderCircle className="h-4 w-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />}
              {entry.save?.current && <span className="text-sm text-muted-foreground">Your save now</span>}
              {entry.save?.canUndo && <UndoButton disabled={waits || !!working} onClick={() => void undo(entry.save)}>Undo</UndoButton>}
              {entry.save?.canGoBack && newest && (
                <UndoButton data-go-back disabled={waits || !!working} onClick={() => void askToGoBack(newest.id, entry.save)}>Go back to this save</UndoButton>
              )}
              {opens && <UndoButton disabled={isBusy || around!.isBusy} onClick={() => around!.onOpenAgain(opens)}>{opens.saveIsThere ? 'Open this save again' : 'Choose the save'}</UndoButton>}
              {back && !isBehind && <BackButton disabled={setupWaits} onClick={() => around!.onUndo(entry.setup!)}>{back === 'run' ? 'Undo this setup' : 'Undo the settings'}</BackButton>}
            </div>
          </div>

          {entry.save ? <Below>{waits ? 'You can change your save when Endstate is done with your apps' : entry.save.canUndo ? onlyTheSave('Undo') : entry.save.canGoBack && 'Only your save goes back. Your apps stay as they are'}</Below>
            : <Below>{setupWaits ? 'You can undo this when Endstate is done with your apps' : [isBehind && 'The setups after this one go back first', (!isBehind || opens) && setupStays(entry.setup, back, onWindows)].filter(Boolean).join('. ')}</Below>}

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

          <Steps title={entry.title} {...(entry.save ? saveSteps(entry.save, rowOf) : { steps: stepsOf(entry.setup, rowOf) })} />
        </section>
      )}

      <Question
        open={step?.phase === 'asks'}
        onClose={clear}
        title={step?.phase === 'asks' ? `Go back to your save of ${inSentence(when(step.to.madeAt, now))}?` : ''}
        text={onlyTheSave('Going back')}
        list={step?.phase === 'asks' && (
          <div role="region" aria-label="What changes in your save" tabIndex={0} className={cn('mt-4 max-h-[40vh] space-y-4 overflow-y-auto rounded-lg py-1 text-left text-sm', FOCUS)}>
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
        )}
        // Only "Cancel" leaves no step. After any other end of the question the button works no more or goes away.
        from={() => (!stepNow.current && goBackButton()) || title.current}
      >
        <SideButton onClick={clear}>Cancel</SideButton>
        <UndoButton onClick={() => { if (step?.phase === 'asks') void undo({ id: step.newest, kind: '' }, step.to); }}>Go back to this save</UndoButton>
      </Question>
    </div>
  );
}

/** "Today, 18:03" inside a sentence. */
const inSentence = (text: string) => text.replace(/^(Today|Yesterday|Time)/, (word) => word.toLowerCase());

/** What a person has to know of the button beside the title. */
const Below = ({ children }: { children: ReactNode }) => (children ? <p className="mt-1.5 break-words text-[13px] text-muted-foreground">{children}</p> : null);

const plainRow = (key: string, name: string, icon?: string): AppRow => ({ key, source: '', ref: '', name, icon, manual: false, update: { kind: 'none' } });

interface StepsShown {
  /** `gone` is the part of the note that went back. */
  steps: Array<{ row: AppRow; note: string; gone?: string; /** It is no app, so it has no icon. */ isAddition?: boolean }>;
  /** What a save by hand could not read. */
  notRead?: string[];
}

/** The apps that a save changed. */
function saveSteps(save: SaveEntry, rowOf: HistoryScreenProps['rowOf']): StepsShown {
  const changed = new Set(save.changes.map((change) => change.key));
  const row = ({ key, name }: SaveChange) => rowOf(key) ?? plainRow(key, name);
  return {
    steps: [
      ...save.changes.map((change) => ({ row: { ...row(change), key: change.key, name: change.name }, note: changeNote(change) })),
      ...save.answers.filter((change) => !changed.has(change.key)).map((change) => ({ row: { ...row(change), key: change.key, name: change.name }, note: changeNote(change, true) })),
    ],
    notRead: save.notRead ? notReadLines(save.notRead) : [],
  };
}

/** The apps that a setup brought. One that is still here has its icon from the last look. */
const stepsOf = (setup: SetupDone, rowOf: HistoryScreenProps['rowOf']): StepsShown['steps'] => setupSteps(setup).map(({ name, ref, source, note, gone, isAddition }) => ({
  row: plainRow(ref ?? name, name, (ref && source && rowOf(appKey({ source, ref }))?.icon) || iconOf({ refs: [ref], name })), note, gone, isAddition,
}));

function Note({ note, gone }: { note: string; gone?: string }) {
  if (!gone) return note;
  const at = note.indexOf(gone);
  return <>{note.slice(0, at)}<s className="text-muted-foreground">{gone}</s><span className="sr-only"> (undone)</span>{note.slice(at + gone.length)}</>;
}

/** The apps of one change as icons, and what happened to each. */
function Steps({ title, steps, notRead = [] }: StepsShown & { title: string }) {
  const [copied, setCopied] = useState(false);
  const apps = steps.filter(({ isAddition }) => !isAddition);
  const size = apps.length > 100 ? 22 : apps.length > 40 ? 29 : 40;
  const copy = () => copyText([title, ...steps.map(({ row, note }) => `${row.name}: ${note}`)].join('\n')).then(() => setCopied(true), () => {});
  return (
    <>
      {notRead.map((line) => (
        <p key={line} className="mt-4 flex items-start gap-2 text-sm">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span className="min-w-0 break-words">{line}</span>
        </p>
      ))}
      {steps.length > 0 && (
        <>
          {/* The names stand in the list below. */}
          {apps.length > 0 && <div aria-hidden="true" data-testid="history-apps" className={cn('mt-5 flex flex-wrap justify-center rounded-2xl border-2 border-foreground/30 bg-panel/60 px-[18px] py-[15px]', size === 40 ? 'gap-[9px]' : 'gap-2')}>
            {apps.map(({ row }, index) => <AppIcon key={`${row.key}#${index}`} row={row} size={size} marks={false} />)}
          </div>}
          <div className="mt-6 flex items-center justify-between gap-4">
            <h3 className="text-[15px] font-semibold">Every step</h3>
            <Button variant="ghost" size="sm" className="gap-1.5 px-3.5 text-[15px] font-normal" onClick={() => void copy()}>
              {copied && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
              <span aria-live="polite">{copied ? 'Copied' : 'Copy all'}</span>
            </Button>
          </div>
          <ul className="mt-1">
            {steps.map(({ row, note, gone }, index) => (
              <li key={`${row.key}#${index}`} className="flex min-h-8 items-baseline gap-3.5 border-b border-border px-2 py-1.5 text-[13.5px]">
                <span className="w-[150px] min-w-0 shrink-0 break-words font-semibold text-foreground/85 lg:w-[210px]">{row.name}</span>
                <span className="min-w-0 flex-1 break-words text-foreground/75"><Note note={note} gone={gone} /></span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
