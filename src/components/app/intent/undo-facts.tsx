import { asLine } from '@/lib/setup-text';
import type { UndoFact } from '@/lib/undo-result';
import { UndoLine } from '../setup/setup-undo';

/** What an undo did, leaves alone or could not do, one line for each fact. An app that is still here has a row of its own. */
export function UndoFacts({ facts }: { facts: UndoFact[] }) {
  return facts.filter(({ app }) => !app).map(({ text, notes = [], error }, index) => (!error && notes.length === 1
    ? <UndoLine key={index} text={asLine(text)} note={asLine(notes[0])} />
    : (
      <div key={index} className="space-y-1 break-words">
        <p role={error ? 'alert' : undefined}>{asLine(text)}</p>
        {notes.map((note) => <p key={note} className="text-muted-foreground">{asLine(note)}</p>)}
      </div>
    )));
}
