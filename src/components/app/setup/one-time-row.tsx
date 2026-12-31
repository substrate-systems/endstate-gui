/** The question about the one-time setup of a package manager, while the run has something else to do without it. */
import { iconOf } from '@/lib/known-apps';
import { sourceName } from '@/lib/source-names';
import { LeftRows } from '../board/left-for-you';
import { WorkingButton } from '../board/parts';
import { Picture } from '../board/picture';
import { useRoom } from '../board/room';
import { cn } from '@/lib/utils';
import { appCount } from './rows';

interface OneTimeRowProps {
  /** The package manager, as the engine calls it. */
  driver?: string;
  /** How many apps wait for it. None: it is for some settings. */
  count: number;
  disabled?: boolean;
  /** Turns these apps off. Absent when the person cannot. */
  onLeaveOut?: () => void;
  /** The yes. Install does the setup, and only then. */
  onSetUp: () => void;
}

export function OneTimeRow({ driver, count, disabled, onLeaveOut, onSetUp }: OneTimeRowProps) {
  const { close } = useRoom();
  const name = driver ? sourceName(driver) : 'One-time setup';
  // Windows asks for a yes, and Linux for the password.
  const what = driver === 'chocolatey' ? 'A free service' : 'Set up once, with your password';
  const comes = count === 0 ? 'Some settings need it' : driver ? `${appCount(count)} ${count === 1 ? 'comes' : 'come'} from it` : `${appCount(count)} ${count === 1 ? 'needs' : 'need'} it`;
  return (
    <section aria-label="One-time setup">
      <LeftRows
        className={cn('mx-auto w-full border-t border-border', close ? 'max-w-[800px]' : 'max-w-[720px]')}
        things={[{
          key: 'one-time', name, picture: <Picture item={{ name, icon: iconOf({ name }), look: 'plain' }} size={36} />, says: `${what}. ${comes}`,
          act: <>
            {onLeaveOut && <WorkingButton working={false} disabled={disabled} onClick={onLeaveOut}>{count === 1 ? 'Leave that app out' : 'Leave these apps out'}</WorkingButton>}
            <WorkingButton working={false} disabled={disabled} onClick={onSetUp} className="border-tone/60 bg-tone/[0.16] hover:bg-tone/30">Set it up</WorkingButton>
          </>,
        }]}
      />
    </section>
  );
}
