import { asLine } from '@/lib/setup-text';
import type { UndoFact } from '@/lib/undo-result';

/** What an undo did, leaves alone or could not do, one line for each fact. */
export function UndoFacts({ facts }: { facts: UndoFact[] }) {
  return facts.map(({ text, notes, error }, index) => (
    <div key={index} className="space-y-1 break-words">
      <p role={error ? 'alert' : undefined}>{asLine(text)}</p>
      {notes?.map((note) => <p key={note} className="text-muted-foreground">{asLine(note)}</p>)}
    </div>
  ));
}
