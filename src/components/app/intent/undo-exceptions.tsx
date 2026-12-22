import type { EndstateRevertData } from '@/types';
import { keptUndoItems, pendingUndoItems, undoNotes } from '@/lib/undo-refusal';

/** Names the settings that an undo leaves alone, with the engine's cause and next step. */
export function UndoExceptions({ data }: { data: EndstateRevertData }) {
  const groups = [
    { items: pendingUndoItems(data), one: '1 setting has to wait', many: 'settings have to wait' },
    { items: keptUndoItems(data), one: '1 setting stays as you changed it', many: 'settings stay as you changed them' },
  ].filter(({ items }) => items.length > 0);
  return groups.map(({ items, one, many }) => (
    <div key={many} className="mb-4 space-y-1 text-xs">
      <p className="font-medium">{items.length === 1 ? one : `${items.length} ${many}`}</p>
      {undoNotes(items).map((note) => <p key={note} className="text-muted-foreground">{note}</p>)}
    </div>
  ));
}
