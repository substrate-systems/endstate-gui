import { useId } from 'react';
import type { EntryText } from '@/lib/restore-entries';

/** Places in full, each with what the run does there. */
export function EntryRows({ rows }: { rows: readonly EntryText[] }) {
  return (
    <ul className="max-h-64 space-y-1.5 overflow-y-auto text-[13.5px]">
      {rows.map(({ place, notes }, index) => (
        <li key={index} className="[overflow-wrap:anywhere]">
          {place}
          {notes.map((note) => <span key={note} className="block text-muted-foreground">{note}</span>)}
        </li>
      ))}
    </ul>
  );
}

/** What the settings of apps write and Undo does not bring back. No box: it comes with those settings. */
export function SettingsUndoLeaves({ rows }: { rows: readonly EntryText[] }) {
  const id = useId();
  if (rows.length === 0) return null;
  return (
    <div role="group" aria-labelledby={id} className="space-y-2 rounded-2xl border border-border p-4">
      <p id={id} className="text-[14px] font-medium">Also part of these settings</p>
      <EntryRows rows={rows} />
    </div>
  );
}

/** What a setup writes and checks itself. The engine takes all of it or none, so one switch stands for everything here. */
export function SetupOwnFiles({ rows, networkPaths }: { rows: readonly EntryText[]; /** What the engine's check after the setup looks at. */ networkPaths: readonly string[] }) {
  const id = useId();
  return (
    <div className="space-y-4">
      {rows.length > 0 && <EntryRows rows={rows} />}
      {networkPaths.length > 0 && (
        <div className="text-[13.5px]">
          <p id={id} className="font-medium">{rows.length > 0 ? 'It also checks' : 'It checks'} places on your network or another computer</p>
          <ul aria-labelledby={id} className="mt-1.5 max-h-32 space-y-1 overflow-y-auto text-muted-foreground">
            {networkPaths.map((path, index) => <li key={index} className="[overflow-wrap:anywhere]">{path}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
