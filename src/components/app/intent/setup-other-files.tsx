import { useId } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { claimedAppNames, describeEntry } from '@/lib/restore-entries';
import type { RestoreEntryRow } from '@/types';

interface SetupOtherFilesProps {
  rows: readonly RestoreEntryRow[];
  /** App names by module id. */
  displayNames: Readonly<Record<string, string>>;
  isSelectedModule: (moduleId: string) => boolean;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

/** What the setup writes besides the settings of its apps. The engine takes all of it or none, so one box stands for every row. */
export function SetupOtherFiles({ rows, displayNames, isSelectedModule, checked, onCheckedChange }: SetupOtherFilesProps) {
  const id = useId();
  const stayOut = claimedAppNames(rows.filter(row => row.claimedModule && isSelectedModule(row.claimedModule)), displayNames);
  return (
    <div role="group" aria-labelledby={id} className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
      <div className="space-y-1">
        <p id={id} className="text-sm font-medium">Other files in this setup</p>
        <p className="text-xs text-muted-foreground">
          The settings above do not include these. A setup from an older version can hold files that Endstate no longer
          saves, and some of them can contain logins. The tick is for all of them.
        </p>
      </div>
      <ul className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
        {rows.map((row, index) => {
          const { place, notes } = describeEntry(row);
          const [app] = claimedAppNames([row], displayNames);
          return (
            <li key={index} className="[overflow-wrap:anywhere]">
              <span>{place}</span>
              {[...(app ? [app] : []), ...notes].map(note => (
                <span key={note} className="block text-muted-foreground">{note}</span>
              ))}
            </li>
          );
        })}
      </ul>
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <Checkbox checked={checked} onCheckedChange={value => onCheckedChange(value === true)} />
        Restore these too
      </label>
      {!checked && stayOut.length > 0 && (
        <p className="text-xs text-foreground">Without this tick, these files of {stayOut.join(', ')} stay out.</p>
      )}
    </div>
  );
}
