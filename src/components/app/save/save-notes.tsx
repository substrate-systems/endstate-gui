import { CommandWarningDetails } from '@/components/app/command-warning-list';
import type { Note } from '@/lib/save-known';

export const notesTitle = (count: number): string => (count === 1 ? '1 note about this save' : `${count} notes about this save`);

/** What the engine says about this save, in its order. */
export function SaveNotes({ notes }: { notes: readonly Note[] }) {
  return (
    <ul aria-label="Notes about this save" className="space-y-2">
      {notes.map((note, index) => (
        <li key={index} className="break-words">{note.text}{note.warning && <CommandWarningDetails warning={note.warning} shown={note.text} />}</li>
      ))}
    </ul>
  );
}
