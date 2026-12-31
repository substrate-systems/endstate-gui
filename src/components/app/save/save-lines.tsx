import { useRef, useState } from 'react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Pill } from '@/components/ui/pill';
import { groupOf, type Table, type Thing, type Turned } from '@/lib/save-choices';
import { namesOf, type KnownSave, type Note } from '@/lib/save-known';
import { joinPhrases } from '@/lib/settings-kind';
import { cn } from '@/lib/utils';
import { FactButton, FactLine } from '../board/fact-line';
import { notesTitle, SaveNotes } from './save-notes';
import { INCOMPLETE_SAVE_NOTE, Mark } from './save-unknown';

/** One sentence about the look, with what the person can do about it. */
export interface Line {
  id: string;
  text: string;
  /** The same with the first names alone, when it has too many for the line below the title. */
  brief?: string;
  /** The save may lack something. */
  warns?: boolean;
  press?: { label: string; run: () => void };
}

interface Answers {
  onLookAgain: () => void;
  onForget: () => void;
  onAccept: () => void;
  /** Turns these on or off: apps, and groups of settings. */
  onChoose: (keys: readonly string[], on: boolean) => void;
}

/** One thing, and not a group of settings or an app with its settings. */
const isOneThing = (names: readonly string[]) => names.length === 1 && !/^(Some s|S)ettings of | its settings$/.test(names[0]);

const LOOK_AGAIN = 'Look again';
/** So many names have room in the line below the title. */
const MOST_NAMES = 3;
/** A sentence with all names, and with the first ones when they are many. No name begins the sentence. */
function sayOf(all: readonly string[], sentence: (names: string) => string): Pick<Line, 'text' | 'brief'> {
  const names = all.map((name) => name.replace(/^(Some s|S)ettings of /, (start) => start.toLowerCase()));
  const isLong = names.length > MOST_NAMES;
  return { text: sentence(joinPhrases(names)), ...(isLong && { brief: sentence(`${names.slice(0, MOST_NAMES - 1).join(', ')} and ${names.length - MOST_NAMES + 1} more`) }) };
}

/** What a look could not say, and what became of the things of the look before it. The most serious comes first. */
export function linesOf({ unreadWords, unsure, labels, lost }: KnownSave, { waiting, gone, lost: away, turned }: Table, { onLookAgain, onForget, onAccept, onChoose }: Answers): Line[] {
  const warnings: Line[] = [
    ...(unreadWords ? [{ id: 'save-unread', text: `${unreadWords}, ${INCOMPLETE_SAVE_NOTE}` }] : []),
    ...unsure.map((note) => ({ id: 'save-unsure', text: note.text })),
  ].map((line, index) => ({ ...line, warns: true, press: index === 0 ? { label: LOOK_AGAIN, run: onLookAgain } : undefined }));
  const lostNames = lost.map((loss) => loss.name);
  const isOneLost = isOneThing(lostNames);
  const leftOut = (id: string, all: readonly Thing[], one: string, many: string, press?: [string, string]): Line[] => {
    const names = namesOf(all, labels);
    const isOne = isOneThing(names);
    return names.length === 0 ? [] : [{ id, ...sayOf(names, (all) => `You left out ${all}. ${isOne ? one : many}.`), press: press && { label: press[isOne ? 0 : 1], run: onForget } }];
  };
  return [
    // An app with a name comes before a place that could not be read.
    ...(lostNames.length > 0 ? [{
      id: 'save-lost', press: { label: 'That’s right', run: onAccept },
      ...sayOf(lostNames, (all) => `Endstate found ${all} before${away.every((thing) => thing.isGone) ? `. ${isOneLost ? 'It is' : 'They are'} no longer on this computer.` : `, and does not find ${isOneLost ? 'it' : 'them'} now`}`),
    }] : []),
    ...warnings,
    ...turned.map((one): Line => ({
      id: 'save-turned', text: turnedWords(one, labels), warns: true,
      press: !one.isIn ? { label: one.rows.length === 1 ? 'Save it' : 'Save them', run: () => onChoose(one.rows.map((row) => row.key), true) }
        // The engine cannot leave out a part of an app, and no part of a group.
        : one.isInside ? { label: 'Leave both out', run: () => onChoose(one.rows.map((row) => row.key), false) }
        : one.isPart ? undefined : { label: 'Leave them out', run: () => onChoose(one.modules.map(groupOf), false) },
    })),
    ...leftOut('save-waiting', waiting, 'Endstate can’t say if it is still on this computer. If it comes back, it stays left out', 'Endstate can’t say if they are still on this computer. If they come back, they stay left out', ['Save it if it comes back', 'Save them if they come back']),
    ...leftOut('save-no-longer', gone, 'It is no longer on this computer', 'They are no longer on this computer'),
  ];
}

function turnedWords({ rows, from = [], modules, isSome, isIn, isInside }: Turned, labels: KnownSave['labels']): string {
  const names = joinPhrases(rows.map((row) => labels.get(row.key)!));
  const isOne = rows.length === 1;
  if (isInside) return `${labels.get(from[0].key)!} is in the save now, as a part of ${names}. Before, you left it out.`;
  if (isIn) {
    const what = `${isSome ? 'Some s' : 'S'}ettings of ${names.replace(/^Settings of /, '')}`;
    return `${what} are in the save now. Before, they were left out with ${joinPhrases(from.map((row) => labels.get(row.key)!))}.`;
  }
  const so = modules.length > 0 ? `, so ${isSome ? 'some of ' : ''}${isOne ? 'its' : 'their'} settings are not in the file any more` : '';
  if (from.length > 0 && !isOne) return `${from[0].name} is back as ${names}. They stay left out${so}.`;
  return from.length > 0 ? `${names} is back and stays left out${so}` : `${names} ${isOne ? 'is' : 'are'} left out${so}`;
}

/** The most important line. It stands in the line below the title, with its button. */
export function LeadLine({ line: { id, text, brief = text, warns, press } }: { line: Line }) {
  return <span role="note" data-testid={id}><FactLine text={brief} warns={warns} act={press && { label: press.label, onPress: press.run }} /></span>;
}

function LineRow({ line: { id, text, warns, press } }: { line: Line }) {
  return (
    <div role="note" data-testid={id} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', !warns && 'text-muted-foreground')}>
      <span className="min-w-0 break-words">{warns && <Mark />}{text}</span>
      {press && <FactButton className="ml-0" onClick={press.run}>{press.label}</FactButton>}
    </div>
  );
}

/** The line for the place below the title, and those behind the button with the notes. What the first one does not say or offer in full stands there too. */
export function withLead(lines: readonly Line[]): { lead?: Line; behind: readonly Line[] } {
  const [first] = lines;
  // A thing that is lost while a place could not be read may well be there.
  const again = first?.id === 'save-lost' && lines.find(({ press }) => press?.label === LOOK_AGAIN)?.press;
  return again ? { lead: { ...first, press: again }, behind: lines } : { lead: first, behind: first?.brief ? lines : lines.slice(1) };
}

/** The lines that do not stand below the title, and what the engine says about this save. */
export function MoreNotes({ lines, notes }: { lines: readonly Line[]; notes: readonly Note[] }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const count = lines.length + notes.length;
  if (count === 0) return null;
  return (
    <>
      <Pill ref={button} aria-haspopup="dialog" onClick={() => setOpen(true)} className="border-warning/50 py-1 text-[13px] text-foreground hover:bg-warning/10 lg:text-[15px]">
        {count === 1 ? '1 note' : `${count} notes`}
      </Pill>
      {open && (
        <AnchoredDialog open onClose={() => setOpen(false)} anchor={() => button.current} side="above" className="tone-save w-[420px] p-5 text-[15px]">
          <DialogTitle className="mb-3 pr-8 text-[17px] font-semibold">{notesTitle(count)}</DialogTitle>
          <DialogDescription className="sr-only">What Endstate says about this save</DialogDescription>
          <div className="space-y-2">
            {/* The line goes away with its press, so the dialog does too, and the focus is back on the button. */}
            {lines.map((line) => <LineRow key={line.id + line.text} line={{ ...line, press: line.press && { ...line.press, run: () => { setOpen(false); line.press!.run(); } } }} />)}
            {notes.length > 0 && <SaveNotes notes={notes} />}
          </div>
        </AnchoredDialog>
      )}
    </>
  );
}
