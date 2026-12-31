/**
 * What Endstate does once a day: it saves what changed, and it compares this computer with the save. Both are rows of the
 * box "Daily check". The switch of the comparison is the consent, so there is no question after it. It needs a save to
 * compare with, and an engine that can set up the daily run here. Turning it off is always possible.
 */

import { useEffect, useState } from 'react';
import { GoButton, SideButton } from '@/components/app/board/parts';
import { Question } from '@/components/app/board/question';
import type { SaveSwitch } from '@/components/app/manage/daily-panel';
import { Input } from '@/components/ui/input';
import { DAILY_CHECK_SWITCH, KEEP_SAVE_SWITCH } from '@/lib/manage-names';
import { dailyLine, keepsWhat } from '@/lib/save-words';
import type { ScheduleRegistrationBlock } from '@/lib/schedule-bridge';
import { RowButton, SettingRow, SwitchRow } from './setting-rows';

/** The switch that the panel of Manage has too. */
export function SaveChangesRow({ on, busy, onChange, daily, onLook }: SaveSwitch) {
  // The person looks at it, so it asks again for what nobody knew.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each visit
  useEffect(() => { onLook?.(); }, []);
  const line = on === null ? { text: 'Endstate could not read whether this is on', warn: false } : dailyLine(on, daily);
  return (
    <>
      <SwitchRow title={KEEP_SAVE_SWITCH} says={keepsWhat({ on, daily }, 'settings')} on={on === true} disabled={busy || on === null} onChange={onChange} />
      {line && <p role="status" className={`!border-t-0 pb-3 text-[13.5px] leading-snug ${line.warn ? 'text-status-warning' : 'text-muted-foreground'}`}>{line.text}</p>}
    </>
  );
}

export interface CompareRowsProps {
  /** Only a service that the engine knows as Endstate Cloud has this name. */
  providerKind?: 'endstate-cloud' | 'self-hosted' | 'unknown';
  enabled: boolean;
  /** HH:MM, 24 hours. */
  time: string;
  autoPush: boolean;
  /** The engine can copy after a check, and the person has a place for it online. */
  autoPushAvailable: boolean;
  /** There is a save to compare with. */
  manifestAvailable: boolean;
  /** Set when the engine cannot set up a daily run here. */
  registrationBlock?: ScheduleRegistrationBlock | null;
  busy?: boolean;
  /** Only for an upload that an older engine left without an answer. */
  uploadUncertainArtifactSha256?: string;
  onDiscardAmbiguousUpload?: () => void;
  onToggle: (enabled: boolean) => void;
  onTimeChange: (time: string) => void;
  onAutoPushToggle: (enabled: boolean) => void;
}

/** The sentence for each reason of the engine. For a reason that this screen does not know, the remedy of the engine stands alone. */
function blockText(block: ScheduleRegistrationBlock): string {
  // The remedy of the engine for this reason names a deb, and a deb is no install on every system that runs an AppImage.
  if (block.reason === 'EPHEMERAL_EXECUTABLE') return 'It cannot run from an AppImage. Install Endstate from a system package or install the command-line tool, then turn this on';
  return ['It cannot run on this computer.', block.remedy].filter(Boolean).join(' ');
}

export function CompareRows({
  providerKind = 'endstate-cloud', enabled, time, autoPush, autoPushAvailable, manifestAvailable, registrationBlock = null, busy = false,
  uploadUncertainArtifactSha256, onDiscardAmbiguousUpload, onToggle, onTimeChange, onAutoPushToggle,
}: CompareRowsProps) {
  const [isAsking, setIsAsking] = useState(false);
  const place = providerKind === 'endstate-cloud' ? 'Endstate Cloud' : providerKind === 'self-hosted' ? 'your self-hosted backup' : 'your backup service';
  const says = registrationBlock ? <span data-testid="continuous-protection-registration-block">{blockText(registrationBlock)}</span> :manifestAvailable ? 'Compares this computer with your save' : 'Save this computer first';
  return (
    <>
      <SwitchRow title={DAILY_CHECK_SWITCH} says={says} warns={!!registrationBlock} on={enabled} onChange={onToggle} disabled={busy || (!enabled && (!manifestAvailable || !!registrationBlock))}>
        <Input type="time" aria-label="Time of the daily check" className="h-9 w-[116px] shrink-0" value={time} disabled={busy || !!registrationBlock} onChange={(event) => { if (event.target.value) onTimeChange(event.target.value); }} />
      </SwitchRow>
      {autoPushAvailable && <SwitchRow title={`Then copy what changed to ${place}`} says="Makes a new save when something changed, and copies it there" on={autoPush} onChange={onAutoPushToggle} disabled={busy} />}
      {uploadUncertainArtifactSha256 && onDiscardAmbiguousUpload && (
        <SettingRow title="One copy may be there already" says={`Look in ${place} first. Endstate does not send it again by itself`} warns>
          <RowButton type="button" disabled={busy} onClick={() => setIsAsking(true)}>Forget this copy</RowButton>
        </SettingRow>
      )}
      <Question open={isAsking} onClose={() => setIsAsking(false)} title="Forget this copy?" text="Endstate stops waiting to send it. Your save on this computer stays." className="tone-manage">
        <GoButton onClick={() => setIsAsking(false)}>Keep it</GoButton>
        <SideButton onClick={() => { onDiscardAmbiguousUpload?.(); setIsAsking(false); }}>Forget it</SideButton>
      </Question>
    </>
  );
}
