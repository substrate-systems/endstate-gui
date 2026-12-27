import { useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { DAILY_CHECK, SAVE_CHANGES_SWITCH } from '@/lib/manage-names';
import { dailyLine } from '@/lib/save-words';
import type { ScheduleDailyRun } from '@/types';
import { OnlyHere } from './only-here';

export interface SaveSwitch {
  /** Null while nobody knows it. */
  on: boolean | null;
  busy: boolean;
  onChange: (on: boolean) => void;
  daily?: ScheduleDailyRun;
  /** The person looks at it, so it asks again for what nobody knew. */
  onLook?: () => void;
}

interface DailyPanelProps extends SaveSwitch {
  /** Whether the engine has a save that it can add to. */
  hasSave: boolean;
  /** The sentence about a file that is older than the save, or null when none is. */
  onlyHere: string | null;
  onSave: () => void;
}

/** The button "Daily check" and its panel, with the switch for the automatic save. */
export function DailyPanel({ on, busy, onChange, daily, onLook, hasSave, onlyHere, onSave }: DailyPanelProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const line = dailyLine(on === true, daily);
  return (
    <>
      <Button ref={button} variant="link" size="inline" aria-haspopup="dialog" className="text-foreground" onClick={() => { setOpen(true); onLook?.(); }}>{DAILY_CHECK}</Button>
      <AnchoredDialog open={open} onClose={() => setOpen(false)} anchor={() => button.current} side="above" className="w-[420px] p-5">
        <DialogTitle className="pr-8 text-base font-semibold leading-tight tracking-normal">{DAILY_CHECK}</DialogTitle>
        <div className="mt-4 flex items-center justify-between gap-5">
          <div className="min-w-0">
            <label htmlFor="manage-save-changes" className="text-[15px]">{SAVE_CHANGES_SWITCH}</label>
            <DialogDescription id="manage-save-changes-note" className="text-[13px] leading-snug text-muted-foreground">Settings are saved when you save by hand</DialogDescription>
          </div>
          <Switch
            id="manage-save-changes"
            className="data-[state=checked]:bg-manage-solid"
            aria-describedby="manage-save-changes-note"
            checked={on === true}
            disabled={busy || on === null || (!hasSave && !on)}
            onCheckedChange={onChange}
          />
        </div>
        {hasSave && onlyHere && <OnlyHere line={onlyHere} onSave={() => { setOpen(false); onSave(); }} className="mt-4 text-[13px] text-muted-foreground" />}
        {!hasSave && (
          <Button variant="link" size="inline" className="mt-4 text-[13px] font-medium text-manage" onClick={() => { setOpen(false); onSave(); }}>
            Save this computer again first
          </Button>
        )}
        {on === null && <p className="mt-4 text-[13px] text-muted-foreground">Endstate could not read whether this is on</p>}
        {line && (
          <p role="status" className="mt-4 flex items-start gap-2 text-[13px] text-muted-foreground">
            {line.warn && <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />}
            <span className="min-w-0 break-words">{line.text}</span>
          </p>
        )}
      </AnchoredDialog>
    </>
  );
}
