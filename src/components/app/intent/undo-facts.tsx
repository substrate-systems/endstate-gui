import type { UndoFact } from '@/lib/undo-result';

/** What an undo did, leaves alone or could not do, one line for each fact. */
export function UndoFacts({ facts }: { facts: UndoFact[] }) {
  return facts.map(({ text, notes, error }, index) => (
    <div key={index} className="space-y-1 break-words text-xs">
      <p role={error ? 'alert' : undefined}>{text}</p>
      {notes?.map((note) => <p key={note} className="text-muted-foreground">{note}</p>)}
    </div>
  ));
}
