import { useId } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { claimedAppNames, describeEntry } from '@/lib/restore-entries';
import type { RestoreEntryRow } from '@/types';

interface SetupOtherFilesProps {
  rows: readonly RestoreEntryRow[];
  /** App names by module id. */
  displayNames: Readonly<Record<string, string>>;
  /** False when the setup has no settings of an app to tick. */
  hasSettingsAbove: boolean;
  isSelectedModule: (moduleId: string) => boolean;
  /** True when the person leaves out an app of the setup. */
  leavesOutApps: boolean;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

const isClaimed = (row: RestoreEntryRow) => !!row.claimedModule;

/** Each place, with the app that the setup names for it, which the engine has not confirmed. */
function PlaceList({ rows, displayNames }: Pick<SetupOtherFilesProps, 'rows' | 'displayNames'>) {
  return (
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
  );
}

/** After a run with the box ticked: what the engine left out all the same, as engine 2.38 does for an app outside the run. */
export function OtherFilesLeftOut({ rows, displayNames }: Pick<SetupOtherFilesProps, 'rows' | 'displayNames'>) {
  const leftOut = rows.filter(row => isClaimed(row) && row.selected === false);
  if (leftOut.length === 0) return null;
  return (
    <div className="mb-4 space-y-2">
      <p className="text-xs">
        These stay out, although the box was ticked, because you left out an app. To restore them, set up again
        with all apps.
      </p>
      <PlaceList rows={leftOut} displayNames={displayNames} />
    </div>
  );
}

/** What the setup writes besides the settings of its apps. The engine has one word for all of it, so one box stands for every row. */
export function SetupOtherFiles({ rows, displayNames, hasSettingsAbove, isSelectedModule, leavesOutApps, checked, onCheckedChange }: SetupOtherFilesProps) {
  const id = useId();
  const stayOut = claimedAppNames(rows.filter(row => row.claimedModule && isSelectedModule(row.claimedModule)), displayNames);
  return (
    <div role="group" aria-labelledby={id} className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
      <div className="space-y-1">
        <p id={id} className="text-sm font-medium">Other files in this setup</p>
        <p className="text-xs text-muted-foreground">
          {hasSettingsAbove && 'The settings above do not include these. '}A setup from an older version, or from someone else, can hold more
          than the settings that Endstate saves. Some of it can contain logins, or replace accounts and lists on this
          computer. The tick is for all of it.
        </p>
      </div>
      <PlaceList rows={rows} displayNames={displayNames} />
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <Checkbox checked={checked} onCheckedChange={value => onCheckedChange(value === true)} />
        Restore these too
      </label>
      {!checked && stayOut.length > 0 && (
        <p className="text-xs text-foreground">Without this tick, files that this setup lists under {stayOut.join(', ')} stay out.</p>
      )}
      {leavesOutApps && rows.some(isClaimed) && (
        <p className="text-xs text-foreground">
          You leave out an app. The tick also covers files that this setup lists under it. If any of them stay out, the
          result names them.
        </p>
      )}
    </div>
  );
}
