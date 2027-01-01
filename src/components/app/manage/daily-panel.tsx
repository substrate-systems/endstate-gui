import { useRef, useState } from 'react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { DAILY_CHECK, DAILY_CHECK_SWITCH, KEEP_SAVE_SWITCH } from '@/lib/manage-names';
import { dailyLine, keepsWhat } from '@/lib/save-words';
import { cn } from '@/lib/utils';
import type { ScheduleDailyRun } from '@/types';
import { LowButton } from '../board/parts';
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

interface DailyPanelProps {
  /** The switch that lets the engine add to the save, or null for an engine without it. */
  save: SaveSwitch | null;
  /** The switch of the check alone, for an engine without the other one. */
  check: Pick<SaveSwitch, 'busy' | 'onChange'> & { on: boolean } | null;
  /** There is a save that the switch can work with. Without one, it can only be turned off. */
  hasSave: boolean;
  /** This computer was never saved. */
  isFirst: boolean;
  /** The sentence about a file that is older than the save, or null when none is. */
  onlyHere: string | null;
  windows: boolean;
  onSave: () => void;
}

/** The quiet button "Daily check" and its card, with the switch and what the daily run says of itself. */
export function DailyPanel({ save, check, hasSave, isFirst, onlyHere, windows, onSave }: DailyPanelProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { on, busy, onChange } = save ?? check!;
  const line = !save ? null : on === null ? { text: 'Endstate could not read whether this is on', warn: false } : dailyLine(on, save.daily);
  return (
    <>
      <LowButton ref={button} aria-haspopup="dialog" onClick={() => { setOpen(true); save?.onLook?.(); }}>{DAILY_CHECK}</LowButton>
      <AnchoredDialog open={open} onClose={() => setOpen(false)} anchor={() => button.current} side="over" className="tone-manage w-[420px] p-5">
        <DialogTitle className="pr-8 text-[16px] font-semibold leading-tight tracking-normal">{DAILY_CHECK}</DialogTitle>
        <div className="mt-4 flex items-center justify-between gap-5">
          <div className="min-w-0">
            <label htmlFor="manage-daily" className="block text-[15px] leading-snug">{save ? KEEP_SAVE_SWITCH : DAILY_CHECK_SWITCH}</label>
            <DialogDescription id="manage-daily-note" className="text-[13px] leading-snug text-muted-foreground">{save ? keepsWhat(save, 'panel', windows) : 'Compares this computer with your save'}</DialogDescription>
          </div>
          <Switch
            id="manage-daily"
            className="data-[state=checked]:bg-tone-solid"
            aria-describedby="manage-daily-note"
            checked={on === true}
            disabled={busy || on === null || (!hasSave && !on)}
            onCheckedChange={onChange}
          />
        </div>
        {line && <p role="status" className={cn('mt-4 break-words rounded-[10px] bg-foreground/[0.07] px-3.5 py-3 text-[13.5px] leading-snug', line.warn ? 'text-status-warning' : 'text-popover-foreground')}>{line.text}</p>}
        {hasSave && onlyHere && <OnlyHere line={onlyHere} onSave={() => { setOpen(false); onSave(); }} className="mt-4 text-[13px] text-muted-foreground" />}
        {!hasSave && (
          <Button variant="link" size="inline" className="mt-4 text-[13px] font-medium text-manage" onClick={() => { setOpen(false); onSave(); }}>
            {isFirst ? 'Save this computer first' : 'Save this computer again first'}
          </Button>
        )}
      </AnchoredDialog>
    </>
  );
}
