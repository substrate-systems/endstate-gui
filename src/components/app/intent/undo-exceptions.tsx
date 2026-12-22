import type { EndstateRevertData } from '@/types';
import { keptUndoItems, pendingItemsOf, pendingUndoItems, undoNotes } from '@/lib/undo-refusal';

/** Names the settings that an undo of one run leaves alone, with the engine's cause and next step. */
export function UndoExceptions({ data, runId }: { data: EndstateRevertData; runId: string | null }) {
  const own = pendingItemsOf(data, runId);
  const groups = [
    { items: own, one: '1 setting has to wait', many: 'settings have to wait' },
    { items: pendingUndoItems(data).filter((item) => !own.includes(item)), one: '1 setting of another setup has to wait', many: 'settings of other setups have to wait' },
    { items: keptUndoItems(data), one: '1 setting stays as you changed it', many: 'settings stay as you changed them' },
  ].filter(({ items }) => items.length > 0);
  return groups.map(({ items, one, many }) => (
    <div key={many} className="mb-4 space-y-1 text-xs">
      <p className="font-medium">{items.length === 1 ? one : `${items.length} ${many}`}</p>
      {undoNotes(items).map((note) => <p key={note} className="text-muted-foreground">{note}</p>)}
    </div>
  ));
}
