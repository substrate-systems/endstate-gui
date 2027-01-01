/** The readable copy of a save with a password, which stays after a setup until the person removes it. */

import { useRef, useState } from 'react';
import { Check, LockOpen } from 'lucide-react';
import { useReadableCopies, type ReadableCopy } from '@/lib/opened-saves';
import { SideButton, WorkingButton } from '../board/parts';
import { Question } from '../board/question';
import { SettingRow } from '../settings/setting-rows';
import { Glyph, Rows } from './setup-unlock';

export interface CopyActions {
  /** Removes the folder. It rejects when the folder stays. */
  onRemove: (folder: string) => Promise<void>;
  /** Whether a later save of this computer can need the copy. */
  isNeeded: (folder: string) => Promise<boolean>;
  /** Opens the folder with the file. */
  onShowFile?: (folder: string) => void;
}

const TITLE = 'A copy of your save, without a password';
const WHERE = 'In Endstate’s own folder on this computer. Your locked file stays';
const STAYS = 'It could not be removed. Delete it yourself';

type Step = 'asks' | 'working' | 'removed' | 'stuck';

/** The row of one copy, or null without one. After the person removed it here, the row stays and says so. */
function useCopyRow(copy: ReadableCopy | undefined, { onRemove, isNeeded, onShowFile }: CopyActions) {
  const [step, setStep] = useState<Step | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  if (!copy && step !== 'removed') return null;
  const isStuck = step === 'stuck' || (step === null && !!copy?.isStuck);
  const remove = async () => {
    setStep('working');
    setStep(await onRemove(copy!.folder).then(() => 'removed' as const, () => 'stuck' as const));
  };
  const press = async () => {
    setStep('working');
    // Without an answer nobody knows it, so the person decides.
    if (await isNeeded(copy!.folder).catch(() => true)) setStep('asks');
    else await remove();
  };
  return {
    warns: isStuck,
    isNews: step === 'stuck',
    says: isStuck ? STAYS : step === 'removed' ? 'Your locked file stays' : WHERE,
    act: step === 'removed'
      ? <span role="status" className="inline-flex shrink-0 items-center gap-1.5 text-[14px] font-semibold text-status-success"><Check className="h-4 w-4" aria-hidden="true" />Removed</span>
      : isStuck ? onShowFile && <WorkingButton working={false} onClick={() => onShowFile(copy!.folder)}>Show the file</WorkingButton>
        : (
          <>
            <WorkingButton ref={button} working={step === 'working'} onClick={() => void press()}>Remove the copy</WorkingButton>
            <Question open={step === 'asks'} onClose={() => setStep(null)} title="Remove the copy?" text="A later save of this computer can then miss settings that came from it" from={() => button.current} className="tone-setup">
              <SideButton onClick={() => setStep(null)}>Keep it</SideButton>
              <SideButton onClick={() => void remove()}>Remove it</SideButton>
            </Question>
          </>
        ),
  };
}

/** Below the apps of a result. `folder`: the copy that this setup used. */
export function CopyLeft({ folder, ...actions }: CopyActions & { folder: string }) {
  const row = useCopyRow(useReadableCopies().find((copy) => copy.folder === folder), actions);
  return row && <Rows label="The copy of your save" className="mt-2" things={[{ key: folder, name: TITLE, picture: <Glyph icon={LockOpen} />, ...row }]} />;
}

function CopySetting({ copy, ...actions }: CopyActions & { copy: ReadableCopy }) {
  const row = useCopyRow(copy, actions);
  return row && <SettingRow title={TITLE} says={row.says} warns={row.warns}>{row.act}</SettingRow>;
}

/** The same in the settings, for each copy that is still there. One that the person just removed stays until they leave. */
export function CopySettings(actions: CopyActions) {
  const copies = useReadableCopies();
  const [seen, setSeen] = useState(copies);
  const fresh = copies.filter(({ folder }) => !seen.some((one) => one.folder === folder));
  if (fresh.length > 0) setSeen([...seen, ...fresh]);
  return seen.map((copy) => <CopySetting key={copy.folder} {...actions} copy={copies.find(({ folder }) => folder === copy.folder) ?? copy} />);
}
