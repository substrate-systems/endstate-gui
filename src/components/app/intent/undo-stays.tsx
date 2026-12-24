import { useId } from 'react';
import { CommandWarningList } from '@/components/app/command-warning-list';
import type { EndstateRevertData } from '@/types';

const STAYS: ReadonlySet<string> = new Set(['kept', 'pending']);

/** True for a row that this undo leaves as it is. */
export const staysAsItIs = (row: { status: string }): boolean => STAYS.has(row.status);

/** The rows that an undo leaves as they are, with the engine's reason and next step, and the engine's warnings. */
export function UndoStays({ data }: { data: EndstateRevertData }) {
  const id = useId();
  const rows = data.results.filter(staysAsItIs);
  return (
    <div className="mb-4 space-y-3 empty:hidden">
      {rows.length > 0 && (
        <div>
          <p id={id} className="text-xs font-medium">Stays as it is</p>
          <ul aria-labelledby={id} className="mt-1 max-h-48 space-y-1.5 overflow-y-auto text-xs">
            {rows.map((row, index) => (
              <li key={index} className="[overflow-wrap:anywhere]">
                <span>{row.targetPath}</span>
                {[row.reason, row.remediation].filter(Boolean).map(text => (
                  <span key={text} className="block text-muted-foreground">{text}</span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      <CommandWarningList warnings={data.warnings} />
    </div>
  );
}
